import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import { z } from 'zod';
import { recordAudit } from '../../lib/audit.js';
import { prisma } from '../../lib/prisma.js';
import { formatIssues } from '../../lib/validation.js';
import { authenticate } from '../../middlewares/auth.js';
import { orgOf, requireOrg } from '../orgs/access.js';
import { LIMITS, computeLines } from './payroll-calc.js';

const MSG = {
  notFound: 'Khong tim thay nhan vien',
  selfEdit: 'Ban khong duoc tu sua cau hinh luong cua minh',
  tooLarge: 'Tong thu nhap hoac khau tru vuot gioi han cho phep',
} as const;

const idParams = z.object({ employeeId: z.string().uuid() });

const itemSchema = z
  .object({
    type: z.enum(['ALLOWANCE', 'DEDUCTION']),
    name: z.string().trim().min(1).max(100),
    kind: z.enum(['FIXED', 'PERCENT']),
    value: z.number().int().min(0),
  })
  .superRefine((item, ctx) => {
    const max = item.kind === 'FIXED' ? LIMITS.maxFixed : LIMITS.maxPercent;
    if (item.value > max) {
      ctx.addIssue({ code: 'custom', path: ['value'], message: 'Gia tri vuot gioi han cho phep' });
    }
  });

const profileSchema = z.object({
  baseSalary: z.number().int().min(0).max(LIMITS.maxBase),
  items: z.array(itemSchema).max(LIMITS.maxItems),
  // Cách tính công riêng của nhân viên (mặc định thứ Hai đến thứ Sáu, 8 giờ/ngày, công chuẩn theo tháng)
  workDaysPerMonth: z.number().int().min(1).max(31).nullable().optional(),
  hoursPerDay: z.number().int().min(1).max(24).optional(),
  workSaturday: z.boolean().optional(),
  annualLeavePct: z.number().int().min(0).max(100).optional(),
  sickLeavePct: z.number().int().min(0).max(100).optional(),
  attendanceBonus: z.number().int().min(0).max(LIMITS.maxFixed).optional(),
});

async function loadProfile(employeeId: string) {
  const profile = await prisma.salaryProfile.findUnique({
    where: { employeeId },
    select: {
      id: true,
      baseSalary: true,
      workDaysPerMonth: true,
      hoursPerDay: true,
      workSaturday: true,
      annualLeavePct: true,
      sickLeavePct: true,
      attendanceBonus: true,
    },
  });
  if (!profile) return null;

  const items = await prisma.salaryItem.findMany({
    where: { profileId: profile.id },
    orderBy: [{ type: 'asc' }, { name: 'asc' }],
    select: { id: true, type: true, name: true, kind: true, value: true },
  });
  const { id: _id, ...config } = profile;
  return { ...config, items };
}

export async function salaryRoutes(app: FastifyInstance) {
  const adminHr = { preHandler: [authenticate, requireOrg('payroll.view', 'payroll.manage')] };
  const manageGuard = { preHandler: [authenticate, requireOrg('payroll.manage')] };

  // Dữ liệu lương không được lưu trong bộ nhớ đệm của trình duyệt hay máy trung gian
  app.addHook('onRequest', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store');
  });

  // ===== Xem cấu hình lương của một nhân viên (ADMIN, HR; ghi nhật ký) =====
  app.get('/payroll/salary/:employeeId', adminHr, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }

    const employee = await prisma.employee.findUnique({
      where: { id: params.data.employeeId, orgId: orgOf(request).orgId },
      select: { id: true, fullName: true, employeeCode: true },
    });
    if (!employee) {
      return reply.code(404).send({ message: MSG.notFound });
    }

    const profile = await loadProfile(employee.id);

    // Xem lương là thao tác nhạy cảm nên luôn ghi nhật ký (không ghi số tiền)
    await recordAudit(request, {
      action: 'PAYROLL_PROFILE_VIEWED',
      entityType: 'Employee',
      entityId: employee.id,
      summary: `Xem cấu hình lương của ${employee.employeeCode}`,
    });

    return { employee, profile };
  });

  // ===== Đặt cấu hình lương (ADMIN, HR; không tự sửa của chính mình) =====
  app.put('/payroll/salary/:employeeId', manageGuard, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }
    const parsed = profileSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send(formatIssues(parsed.error));
    }
    const { baseSalary, items, ...config } = parsed.data;

    const employee = await prisma.employee.findUnique({
      where: { id: params.data.employeeId, orgId: orgOf(request).orgId },
      select: { id: true, fullName: true, employeeCode: true, userId: true },
    });
    if (!employee) {
      return reply.code(404).send({ message: MSG.notFound });
    }

    // Chống tự tăng lương
    if (employee.userId === request.user.sub && !orgOf(request).isOwner) {
      return reply.code(403).send({ message: MSG.selfEdit });
    }

    // Bảo đảm mọi số tiền sau này luôn vừa kiểu Int của database
    const { allowancesTotal, deductionsTotal } = computeLines(baseSalary, items);
    if (baseSalary + allowancesTotal > LIMITS.maxTotal || deductionsTotal > LIMITS.maxTotal) {
      return reply.code(400).send({ message: MSG.tooLarge });
    }

    await prisma.$transaction(async (tx) => {
      const profile = await tx.salaryProfile.upsert({
        where: { employeeId: employee.id },
        update: { baseSalary, ...config },
        create: { employeeId: employee.id, orgId: orgOf(request).orgId, baseSalary, ...config },
        select: { id: true },
      });
      await tx.salaryItem.deleteMany({ where: { profileId: profile.id } });
      if (items.length > 0) {
        await tx.salaryItem.createMany({
          data: items.map((item) => ({ profileId: profile.id, ...item })),
        });
      }
    });

    await recordAudit(request, {
      action: 'PAYROLL_PROFILE_UPDATED',
      entityType: 'Employee',
      entityId: employee.id,
      summary: `Cập nhật cấu hình lương của ${employee.employeeCode}`,
    });

    return {
      employee: { id: employee.id, fullName: employee.fullName, employeeCode: employee.employeeCode },
      profile: await loadProfile(employee.id),
    };
  });
}