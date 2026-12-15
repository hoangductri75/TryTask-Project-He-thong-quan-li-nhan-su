import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import { z } from 'zod';
import type { Prisma } from '../../generated/prisma/client.js';
import { companyDateString } from '../../config/time.js';
import { approvedWfhDays } from '../attendance/attendance-rules.js';
import { recordAudit } from '../../lib/audit.js';
import { prisma } from '../../lib/prisma.js';
import { formatIssues } from '../../lib/validation.js';
import { authenticate } from '../../middlewares/auth.js';
import { orgOf, requireOrg } from '../orgs/access.js';
import { computePayslip, monthRange, paidDaysOf, round2, weekdaysInMonth } from './payroll-calc.js';
import { payTokenValid } from './pay-pin.routes.js';
import type { SalaryItemInput } from './payroll-calc.js';

const DAY_MS = 24 * 60 * 60 * 1000;

const MSG = {
  noProfile: 'Tai khoan chua lien ket ho so nhan vien',
  notFound: 'Khong tim thay ky luong',
  monthExists: 'Ky luong thang nay da ton tai',
  futureMonth: 'Khong the tao ky luong cho thang tuong lai',
  locked: 'Bang luong da chot, khong the thay doi',
  notGenerated: 'Chua tinh luong cho ky nay',
} as const;

const idParams = z.object({ id: z.string().uuid() });
const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Thang phai co dang YYYY-MM');

const createSchema = z.object({
  month: monthSchema,
  standardDays: z.number().int().min(1).max(31).optional(),
});
const updateSchema = z.object({ standardDays: z.number().int().min(1).max(31) });

const adjustSchema = z.object({
  paidDays: z.number().min(0).max(31).nullable().optional(),
  items: z
    .array(
      z.object({
        type: z.enum(['ALLOWANCE', 'DEDUCTION']),
        name: z.string().trim().min(1).max(100),
        amount: z.number().int().min(0).max(100_000_000),
      }),
    )
    .max(10),
});

// Dùng để thoát khỏi transaction khi kỳ lương đã bị chốt giữa chừng
class LockedError extends Error {}
// Một dòng kết quả tính lương của một nhân viên (trước khi ghi vào database)
type GeneratedRow = {
  employee: { id: string; employeeCode: string; fullName: string };
  baseSalary: number;
  standardDays: number;
  paidDays: number;
  unpaidLeaveDays: number;
  manualPaidDays: number | null;
  manualLines: { type: 'ALLOWANCE' | 'DEDUCTION'; name: string; amount: number }[];
  calc: ReturnType<typeof computePayslip>;
};
function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 'P2002'
  );
}

const payslipSelect = {
  id: true,
  employeeId: true,
  employeeCode: true,
  employeeName: true,
  baseSalary: true,
  standardDays: true,
  paidDays: true,
  unpaidLeaveDays: true,
  earnedBase: true,
  allowancesTotal: true,
  deductionsTotal: true,
  grossPay: true,
  netPay: true,
  manualPaidDays: true,
  items: { select: { type: true, name: true, amount: true, manual: true } },
} as const;

type PayslipRow = Prisma.PayslipGetPayload<{ select: typeof payslipSelect }>;

function serializePayslip(p: PayslipRow) {
  // Phụ cấp xếp trước, khấu trừ xếp sau
  const items = [...p.items].sort(
    (a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name),
  );
  return {
    id: p.id,
    employeeId: p.employeeId,
    employeeCode: p.employeeCode,
    employeeName: p.employeeName,
    baseSalary: p.baseSalary,
    standardDays: p.standardDays,
    paidDays: p.paidDays,
    unpaidLeaveDays: p.unpaidLeaveDays,
    earnedBase: p.earnedBase,
    allowancesTotal: p.allowancesTotal,
    deductionsTotal: p.deductionsTotal,
    grossPay: p.grossPay,
    netPay: p.netPay,
    manualPaidDays: p.manualPaidDays,
    items,
  };
}

// Chống "tiêm công thức": ô văn bản bắt đầu bằng = + - @ có thể bị Excel hiểu là công thức
function csvCell(value: string | number): string {
  let text = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function addTo(map: Map<string, Set<string>>, key: string, values: string[]) {
  const set = map.get(key) ?? new Set<string>();
  for (const v of values) set.add(v);
  map.set(key, set);
}

export async function payrollRoutes(app: FastifyInstance) {
  const adminHr = {
    preHandler: [authenticate, requireOrg('payroll.view', 'payroll.manage', 'payroll.finalize')],
  };
  const manageGuard = { preHandler: [authenticate, requireOrg('payroll.manage')] };
  const adminOnly = { preHandler: [authenticate, requireOrg('payroll.finalize')] };

  // Dữ liệu lương không được lưu trong bộ nhớ đệm của trình duyệt hay máy trung gian
  app.addHook('onRequest', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store');
  });

  // ===== Danh sách kỳ lương =====
  app.get('/payroll/periods', adminHr, async (request) => {
    const rows = await prisma.payrollPeriod.findMany({
      where: { orgId: orgOf(request).orgId },
      orderBy: { month: 'desc' },
      take: 60,
      select: {
        id: true,
        month: true,
        standardDays: true,
        status: true,
        generatedAt: true,
        finalizedAt: true,
        _count: { select: { payslips: true } },
      },
    });

    return {
      periods: rows.map((r) => ({
        id: r.id,
        month: r.month,
        standardDays: r.standardDays,
        status: r.status,
        generatedAt: r.generatedAt ? r.generatedAt.toISOString() : null,
        finalizedAt: r.finalizedAt ? r.finalizedAt.toISOString() : null,
        payslipCount: r._count.payslips,
      })),
    };
  });

  // ===== Tạo kỳ lương mới (bản nháp) =====
  app.post('/payroll/periods', manageGuard, async (request, reply) => {
    const parsed = createSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send(formatIssues(parsed.error));
    }
    const { month } = parsed.data;

    // Chuỗi YYYY-MM so sánh được trực tiếp theo thứ tự thời gian
    if (month > companyDateString().slice(0, 7)) {
      return reply.code(400).send({ message: MSG.futureMonth });
    }

    const standardDays = parsed.data.standardDays ?? weekdaysInMonth(month);

    try {
      const created = await prisma.payrollPeriod.create({
        data: { orgId: orgOf(request).orgId, month, standardDays, createdByUserId: request.user.sub },
        select: { id: true, month: true, standardDays: true, status: true },
      });

      await recordAudit(request, {
        action: 'PAYROLL_PERIOD_CREATED',
        entityType: 'PayrollPeriod',
        entityId: created.id,
        summary: `Tạo kỳ lương ${month}`,
      });

      return reply.code(201).send({ period: created });
    } catch (err) {
      if (isUniqueViolation(err)) {
        return reply.code(409).send({ message: MSG.monthExists });
      }
      throw err;
    }
  });

  // ===== Sửa ngày công chuẩn (chỉ khi còn là bản nháp) =====
  app.patch('/payroll/periods/:id', manageGuard, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }
    const parsed = updateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send(formatIssues(parsed.error));
    }

    const period = await prisma.payrollPeriod.findUnique({
      where: { id: params.data.id, orgId: orgOf(request).orgId },
      select: { id: true, month: true, status: true },
    });
    if (!period) {
      return reply.code(404).send({ message: MSG.notFound });
    }

    const claimed = await prisma.payrollPeriod.updateMany({
      where: { id: period.id, status: 'DRAFT' },
      data: { standardDays: parsed.data.standardDays },
    });
    if (claimed.count !== 1) {
      return reply.code(409).send({ message: MSG.locked });
    }

    await recordAudit(request, {
      action: 'PAYROLL_PERIOD_UPDATED',
      entityType: 'PayrollPeriod',
      entityId: period.id,
      summary: `Đổi ngày công chuẩn kỳ lương ${period.month}`,
    });

    return reply.code(204).send();
  });

  // ===== Tính lương: tạo (hoặc tạo lại) phiếu lương từ dữ liệu chấm công và nghỉ phép =====
  app.post('/payroll/periods/:id/generate', manageGuard, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }

    const period = await prisma.payrollPeriod.findUnique({
      where: { id: params.data.id, orgId: orgOf(request).orgId },
      select: { id: true, month: true, standardDays: true, status: true },
    });
    if (!period) {
      return reply.code(404).send({ message: MSG.notFound });
    }
    if (period.status !== 'DRAFT') {
      return reply.code(409).send({ message: MSG.locked });
    }

    const { start, end } = monthRange(period.month);
    const lastDay = new Date(end.getTime() - DAY_MS);

    // Nhân viên có cấu hình lương và đã vào làm trước hoặc trong tháng này
    const profiles = await prisma.salaryProfile.findMany({
      where: { employee: { orgId: orgOf(request).orgId, hireDate: { lt: end } } },
      take: 2000,
      select: {
        baseSalary: true,
        workDaysPerMonth: true,
        workSaturday: true,
        annualLeavePct: true,
        sickLeavePct: true,
        attendanceBonus: true,
        items: { select: { type: true, name: true, kind: true, value: true } },
        employee: { select: { id: true, employeeCode: true, fullName: true, status: true } },
      },
    });

    const employeeIds = profiles.map((p) => p.employee.id);

    const [attendanceRecords, wfhDays, leaves, previous] = await Promise.all([
      prisma.attendanceRecord.findMany({
        where: { employeeId: { in: employeeIds }, workDate: { gte: start, lt: end } },
        select: { employeeId: true, workDate: true },
      }),
      approvedWfhDays(employeeIds, start, end), // ngày làm tại nhà đã duyệt tính như có đi làm
      prisma.leaveRequest.findMany({
        where: {
          employeeId: { in: employeeIds },
          status: 'APPROVED',
          startDate: { lt: end },
          endDate: { gte: start },
        },
        select: { employeeId: true, type: true, startDate: true, endDate: true },
      }),
      // Những chỉnh sửa tay của kế toán ở lần tính trước được giữ lại khi tính lại
      prisma.payslip.findMany({
        where: { periodId: period.id },
        select: {
          employeeId: true,
          manualPaidDays: true,
          items: { where: { manual: true }, select: { type: true, name: true, amount: true } },
        },
      }),
    ]);
    const attendance = [...attendanceRecords, ...wfhDays];
    const manualBy = new Map(previous.map((x) => [x.employeeId, x]));

    const rows: GeneratedRow[] = [];
    for (const p of profiles) {
      const standardDays = p.workDaysPerMonth ?? period.standardDays;
      const calcDays = paidDaysOf({
        attendance: attendance.filter((a) => a.employeeId === p.employee.id).map((a) => a.workDate),
        leaves: leaves.filter((l) => l.employeeId === p.employee.id),
        start,
        lastDay,
        workSaturday: p.workSaturday,
        annualPct: p.annualLeavePct,
        sickPct: p.sickLeavePct,
      });
      const manual = manualBy.get(p.employee.id);
      const paidDays = Math.min(standardDays, manual?.manualPaidDays ?? calcDays.paidDays);

      // Người đã nghỉ việc mà không có ngày công nào trong tháng thì không có phiếu lương
      if (p.employee.status === 'RESIGNED' && paidDays === 0) continue;

      // Thưởng chuyên cần: đủ công và không nghỉ không lương
      const autoLines =
        p.attendanceBonus > 0 && calcDays.unpaidLeaveDays === 0 && calcDays.paidDays >= standardDays
          ? [{ type: 'ALLOWANCE' as const, name: 'Thưởng chuyên cần', amount: p.attendanceBonus }]
          : [];
      const manualLines = manual?.items ?? [];

      const items: SalaryItemInput[] = p.items;
      const calc = computePayslip(p.baseSalary, items, standardDays, paidDays, [...autoLines, ...manualLines]);
      rows.push({
        employee: p.employee,
        baseSalary: p.baseSalary,
        standardDays,
        paidDays: round2(paidDays),
        unpaidLeaveDays: calcDays.unpaidLeaveDays,
        manualPaidDays: manual?.manualPaidDays ?? null,
        manualLines,
        calc,
      });
    }

    try {
      await prisma.$transaction(
        async (tx) => {
          // "Khóa" kỳ lương: nếu giữa chừng có người chốt thì dừng ngay
          const locked = await tx.payrollPeriod.updateMany({
            where: { id: period.id, status: 'DRAFT' },
            data: { generatedAt: new Date() },
          });
          if (locked.count !== 1) throw new LockedError();

          await tx.payslip.deleteMany({ where: { periodId: period.id } });
          for (const r of rows) {
            await tx.payslip.create({
              data: {
                periodId: period.id,
                employeeId: r.employee.id,
                employeeCode: r.employee.employeeCode,
                employeeName: r.employee.fullName,
                baseSalary: r.baseSalary,
                standardDays: r.standardDays,
                paidDays: r.paidDays,
                unpaidLeaveDays: r.unpaidLeaveDays,
                manualPaidDays: r.manualPaidDays,
                earnedBase: r.calc.earnedBase,
                allowancesTotal: r.calc.allowancesTotal,
                deductionsTotal: r.calc.deductionsTotal,
                grossPay: r.calc.grossPay,
                netPay: r.calc.netPay,
                items: {
                  create: r.calc.lines.map((l) => ({
                    ...l,
                    manual: r.manualLines.some((m) => m.type === l.type && m.name === l.name && m.amount === l.amount),
                  })),
                },
              },
            });
          }
        },
        { timeout: 30_000 },
      );
    } catch (err) {
      if (err instanceof LockedError) {
        return reply.code(409).send({ message: MSG.locked });
      }
      throw err;
    }

    await recordAudit(request, {
      action: 'PAYROLL_GENERATED',
      entityType: 'PayrollPeriod',
      entityId: period.id,
      summary: `Tính lương kỳ ${period.month} (${rows.length} phiếu)`,
    });

    return { generated: rows.length };
  });

  // ===== Chốt kỳ lương (chỉ ADMIN): sau khi chốt không sửa được nữa =====
  app.post('/payroll/periods/:id/finalize', adminOnly, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }

    const period = await prisma.payrollPeriod.findUnique({
      where: { id: params.data.id, orgId: orgOf(request).orgId },
      select: {
        id: true,
        month: true,
        status: true,
        generatedAt: true,
        _count: { select: { payslips: true } },
      },
    });
    if (!period) {
      return reply.code(404).send({ message: MSG.notFound });
    }
    if (period.status !== 'DRAFT') {
      return reply.code(409).send({ message: MSG.locked });
    }
    if (!period.generatedAt || period._count.payslips === 0) {
      return reply.code(409).send({ message: MSG.notGenerated });
    }

    const claimed = await prisma.payrollPeriod.updateMany({
      where: { id: period.id, status: 'DRAFT' },
      data: {
        status: 'FINALIZED',
        finalizedAt: new Date(),
        finalizedByUserId: request.user.sub,
      },
    });
    if (claimed.count !== 1) {
      return reply.code(409).send({ message: MSG.locked });
    }

    // Báo cho các nhân viên có tài khoản. Lỗi ở đây không làm hỏng việc chốt lương.
    try {
      const slips = await prisma.payslip.findMany({
        where: { periodId: period.id },
        select: { employee: { select: { userId: true } } },
      });
      const userIds = slips
        .map((s) => s.employee?.userId ?? null)
        .filter((id): id is string => id !== null);
      if (userIds.length > 0) {
        await prisma.notification.createMany({
          data: userIds.map((userId) => ({
            userId,
            orgId: orgOf(request).orgId,
            type: 'PAYROLL',
            title: `Phiếu lương tháng ${period.month} đã sẵn sàng`,
          })),
        });
      }
    } catch (err) {
      request.log.error({ err }, 'Khong tao duoc thong bao phieu luong');
    }

    await recordAudit(request, {
      action: 'PAYROLL_FINALIZED',
      entityType: 'PayrollPeriod',
      entityId: period.id,
      summary: `Chốt kỳ lương ${period.month}`,
    });

    return reply.code(204).send();
  });

  // ===== Chi tiết một kỳ lương kèm toàn bộ phiếu (ADMIN, HR; ghi nhật ký) =====
  app.get('/payroll/periods/:id', adminHr, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }

    const period = await prisma.payrollPeriod.findUnique({
      where: { id: params.data.id, orgId: orgOf(request).orgId },
      select: {
        id: true,
        month: true,
        standardDays: true,
        status: true,
        generatedAt: true,
        finalizedAt: true,
        payslips: { orderBy: [{ employeeCode: 'asc' }], select: payslipSelect },
      },
    });
    if (!period) {
      return reply.code(404).send({ message: MSG.notFound });
    }

    await recordAudit(request, {
      action: 'PAYROLL_VIEWED',
      entityType: 'PayrollPeriod',
      entityId: period.id,
      summary: `Xem bảng lương kỳ ${period.month}`,
    });

    const payslips = period.payslips.map(serializePayslip);
    return {
      period: {
        id: period.id,
        month: period.month,
        standardDays: period.standardDays,
        status: period.status,
        generatedAt: period.generatedAt ? period.generatedAt.toISOString() : null,
        finalizedAt: period.finalizedAt ? period.finalizedAt.toISOString() : null,
      },
      payslips,
      summary: {
        employees: payslips.length,
        totalGross: payslips.reduce((sum, p) => sum + p.grossPay, 0),
        totalNet: payslips.reduce((sum, p) => sum + p.netPay, 0),
      },
    };
  });

  // ===== Xuất bảng lương ra file CSV (mở được bằng Excel) =====
  app.get('/payroll/periods/:id/export', adminHr, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }

    const period = await prisma.payrollPeriod.findUnique({
      where: { id: params.data.id, orgId: orgOf(request).orgId },
      select: {
        id: true,
        month: true,
        payslips: { orderBy: [{ employeeCode: 'asc' }], select: payslipSelect },
      },
    });
    if (!period) {
      return reply.code(404).send({ message: MSG.notFound });
    }

    const header = [
      'Mã NV',
      'Họ tên',
      'Lương cơ bản',
      'Ngày công chuẩn',
      'Ngày công tính lương',
      'Ngày nghỉ không lương',
      'Lương theo ngày công',
      'Phụ cấp',
      'Khấu trừ',
      'Tổng thu nhập',
      'Thực lĩnh',
    ];
    const lines = [header.map(csvCell).join(',')];
    for (const p of period.payslips) {
      lines.push(
        [
          p.employeeCode,
          p.employeeName,
          p.baseSalary,
          p.standardDays,
          p.paidDays,
          p.unpaidLeaveDays,
          p.earnedBase,
          p.allowancesTotal,
          p.deductionsTotal,
          p.grossPay,
          p.netPay,
        ]
          .map(csvCell)
          .join(','),
      );
    }

    if ((request.query as { format?: string } | undefined)?.format === 'json') {
      await recordAudit(request, {
        action: 'PAYROLL_EXPORTED',
        entityType: 'PayrollPeriod',
        entityId: period.id,
        summary: `Xuất bảng lương kỳ ${period.month}`,
      });
      return {
        month: period.month,
        headers: header,
        rows: period.payslips.map((p) => [
          p.employeeCode,
          p.employeeName,
          p.baseSalary,
          p.standardDays,
          p.paidDays,
          p.unpaidLeaveDays,
          p.earnedBase,
          p.allowancesTotal,
          p.deductionsTotal,
          p.grossPay,
          p.netPay,
        ]),
      };
    }

    await recordAudit(request, {
      action: 'PAYROLL_EXPORTED',
      entityType: 'PayrollPeriod',
      entityId: period.id,
      summary: `Xuất bảng lương kỳ ${period.month}`,
    });

    return reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="bang-luong-${period.month}.csv"`)
      .send(`\uFEFF${lines.join('\r\n')}`); // \uFEFF giúp Excel đọc đúng tiếng Việt
  });

  // ===== Điều chỉnh tay một phiếu lương (kế toán): số công và các khoản cộng/trừ thêm =====
  app.put('/payroll/payslips/:id/adjust', manageGuard, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID khong hop le' });
    const parsed = adjustSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send(formatIssues(parsed.error));

    const slip = await prisma.payslip.findFirst({
      where: { id: params.data.id, period: { orgId: orgOf(request).orgId } },
      select: {
        id: true,
        employeeId: true,
        employeeCode: true,
        baseSalary: true,
        standardDays: true,
        paidDays: true,
        manualPaidDays: true,
        period: { select: { status: true } },
        items: { where: { manual: false }, select: { type: true, name: true, amount: true } },
      },
    });
    if (!slip) return reply.code(404).send({ message: MSG.notFound });
    if (slip.period.status !== 'DRAFT') return reply.code(409).send({ message: MSG.locked });

    const { paidDays, items } = parsed.data;
    if (paidDays !== undefined && paidDays !== null && paidDays > slip.standardDays) {
      return reply.code(400).send({ message: 'So cong khong duoc vuot cong chuan' });
    }

    // Phần không sửa tay (lương cấu hình + chuyên cần) giữ nguyên, chỉ thay các dòng nhập tay
    const keepManualPaid = paidDays === undefined ? slip.manualPaidDays : paidDays;
    const effectivePaid = keepManualPaid ?? slip.paidDays;
    const autoLines = slip.items;
    const calc = computePayslip(slip.baseSalary, [], slip.standardDays, effectivePaid, [...autoLines, ...items]);
    if (calc.grossPay > 1_500_000_000) return reply.code(400).send({ message: 'Tong thu nhap vuot gioi han cho phep' });

    await prisma.$transaction(async (tx) => {
      await tx.payslipItem.deleteMany({ where: { payslipId: slip.id, manual: true } });
      if (items.length > 0) {
        await tx.payslipItem.createMany({ data: items.map((i) => ({ ...i, payslipId: slip.id, manual: true })) });
      }
      await tx.payslip.update({
        where: { id: slip.id },
        data: {
          manualPaidDays: keepManualPaid,
          paidDays: round2(effectivePaid),
          earnedBase: calc.earnedBase,
          allowancesTotal: calc.allowancesTotal,
          deductionsTotal: calc.deductionsTotal,
          grossPay: calc.grossPay,
          netPay: calc.netPay,
        },
      });
    });
    await recordAudit(request, {
      action: 'PAYSLIP_ADJUSTED',
      entityType: 'Payslip',
      entityId: slip.id,
      summary: `Điều chỉnh tay phiếu lương ${slip.employeeCode}`,
    });
    const row = await prisma.payslip.findUniqueOrThrow({ where: { id: slip.id }, select: payslipSelect });
    return { payslip: serializePayslip(row) };
  });

  // ===== Lương của tôi: cần mã PIN. Trả các kỳ đã chốt, cùng số liệu tạm tính tháng này =====
  app.get('/payroll/me', { preHandler: [authenticate, requireOrg()] }, async (request, reply) => {
    if (!payTokenValid(request)) {
      return reply.code(403).send({ message: 'Can nhap ma PIN de xem luong', code: 'PIN_REQUIRED' });
    }
    const me = await prisma.employee.findFirst({
      where: { userId: request.user.sub, orgId: orgOf(request).orgId },
      select: {
        id: true,
        salaryProfile: {
          select: {
            baseSalary: true,
            workDaysPerMonth: true,
            hoursPerDay: true,
            workSaturday: true,
            annualLeavePct: true,
            sickLeavePct: true,
            attendanceBonus: true,
            items: { select: { type: true, name: true, kind: true, value: true } },
          },
        },
      },
    });
    if (!me) {
      return reply.code(404).send({ message: MSG.noProfile });
    }

    const rows = await prisma.payslip.findMany({
      where: { employeeId: me.id, period: { status: 'FINALIZED' } },
      orderBy: { period: { month: 'desc' } },
      take: 36,
      select: { ...payslipSelect, period: { select: { month: true } } },
    });

    // Tạm tính tháng hiện tại từ công đã chấm đến hôm nay
    let estimate = null;
    const sp = me.salaryProfile;
    if (sp) {
      const month = companyDateString().slice(0, 7);
      const { start, end } = monthRange(month);
      const lastDay = new Date(end.getTime() - DAY_MS);
      const [attRecords, wfh, lv] = await Promise.all([
        prisma.attendanceRecord.findMany({ where: { employeeId: me.id, workDate: { gte: start, lt: end } }, select: { workDate: true } }),
        approvedWfhDays([me.id], start, end),
        prisma.leaveRequest.findMany({
          where: { employeeId: me.id, status: 'APPROVED', startDate: { lt: end }, endDate: { gte: start } },
          select: { type: true, startDate: true, endDate: true },
        }),
      ]);
      const period = await prisma.payrollPeriod.findFirst({
        where: { orgId: orgOf(request).orgId, month },
        select: { standardDays: true },
      });
      const standardDays = sp.workDaysPerMonth ?? period?.standardDays ?? weekdaysInMonth(month);
      const d = paidDaysOf({
        attendance: [...attRecords, ...wfh].map((a) => a.workDate),
        leaves: lv,
        start,
        lastDay,
        workSaturday: sp.workSaturday,
        annualPct: sp.annualLeavePct,
        sickPct: sp.sickLeavePct,
      });
      const paidDays = Math.min(standardDays, d.paidDays);
      const bonus =
        sp.attendanceBonus > 0 && d.unpaidLeaveDays === 0 && d.paidDays >= standardDays
          ? [{ type: 'ALLOWANCE' as const, name: 'Thưởng chuyên cần', amount: sp.attendanceBonus }]
          : [];
      const calc = computePayslip(sp.baseSalary, sp.items, standardDays, paidDays, bonus);
      estimate = {
        month,
        baseSalary: sp.baseSalary,
        standardDays,
        paidDays,
        unpaidLeaveDays: d.unpaidLeaveDays,
        earnedBase: calc.earnedBase,
        allowancesTotal: calc.allowancesTotal,
        deductionsTotal: calc.deductionsTotal,
        grossPay: calc.grossPay,
        netPay: calc.netPay,
        items: calc.lines,
      };
    }

    return {
      payslips: rows.map((r) => ({ month: r.period.month, ...serializePayslip(r) })),
      estimate,
      config: sp
        ? {
            baseSalary: sp.baseSalary,
            workDaysPerMonth: sp.workDaysPerMonth,
            hoursPerDay: sp.hoursPerDay,
            workSaturday: sp.workSaturday,
            annualLeavePct: sp.annualLeavePct,
            sickLeavePct: sp.sickLeavePct,
            attendanceBonus: sp.attendanceBonus,
          }
        : null,
    };
  });
}
