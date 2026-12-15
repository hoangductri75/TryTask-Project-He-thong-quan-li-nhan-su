import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import { z } from 'zod';
import { companyDateString, toDateOnlyUtc } from '../../config/time.js';
import { prisma } from '../../lib/prisma.js';
import { formatIssues } from '../../lib/validation.js';
import { authenticate } from '../../middlewares/auth.js';
import { orgOf, requireOrg } from '../orgs/access.js';
import { approvedWfhDays, evaluateProof, isWfhOn, loadSettings, proofSchema, savePhoto } from './attendance-rules.js';

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngay phai co dang YYYY-MM-DD')
  .refine((s) => {
    const d = toDateOnlyUtc(s);
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
  }, 'Ngay khong ton tai');

const monthString = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Thang phai co dang YYYY-MM');

const dailyQuery = z.object({ date: dateString.optional() });
const monthQuery = z.object({ month: monthString.optional() });

const recordSelect = {
  id: true,
  workDate: true,
  checkInAt: true,
  checkOutAt: true,
  checkInPlace: true,
  checkOutPlace: true,
  photos: { select: { id: true, kind: true } },
} as const;

type RecordRow = {
  id: string;
  workDate: Date;
  checkInAt: Date;
  checkOutAt: Date | null;
  checkInPlace?: string | null;
  checkOutPlace?: string | null;
  photos?: { id: string; kind: string }[];
};

// Số phút làm việc; chưa ra ca thì chưa tính được
function workedMinutes(r: Pick<RecordRow, 'checkInAt' | 'checkOutAt'>): number | null {
  if (!r.checkOutAt) return null;
  return Math.round((r.checkOutAt.getTime() - r.checkInAt.getTime()) / 60000);
}

function serializeRecord(r: RecordRow) {
  return {
    id: r.id,
    workDate: r.workDate.toISOString().slice(0, 10),
    checkInAt: r.checkInAt.toISOString(),
    checkOutAt: r.checkOutAt ? r.checkOutAt.toISOString() : null,
    workedMinutes: workedMinutes(r),
    checkInPlace: r.checkInPlace ?? null,
    checkOutPlace: r.checkOutPlace ?? null,
    checkInPhotoId: r.photos?.find((p) => p.kind === 'IN')?.id ?? null,
    checkOutPhotoId: r.photos?.find((p) => p.kind === 'OUT')?.id ?? null,
  };
}

// Lỗi "trùng khóa duy nhất" của database (mã P2002)
function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 'P2002'
  );
}

// Hồ sơ nhân viên gắn với tài khoản đang đăng nhập
function findMyEmployee(userId: string, orgId: string) {
  return prisma.employee.findFirst({
    where: { userId, orgId },
    select: { id: true, status: true },
  });
}

export async function attendanceRoutes(app: FastifyInstance) {
  // ===== Trạng thái chấm công hôm nay của tôi =====
  app.get('/attendance/today', { preHandler: [authenticate, requireOrg()] }, async (request, reply) => {
    const me = await findMyEmployee(request.user.sub, orgOf(request).orgId);
    if (!me) {
      return reply.code(404).send({ message: 'Tai khoan chua lien ket ho so nhan vien' });
    }

    const today = companyDateString();
    const record = await prisma.attendanceRecord.findUnique({
      where: { employeeId_workDate: { employeeId: me.id, workDate: toDateOnlyUtc(today) } },
      select: recordSelect,
    });

    const orgId = orgOf(request).orgId;
    const [settings, offices, wfh] = await Promise.all([
      loadSettings(orgId),
      prisma.officeLocation.findMany({
        where: { orgId },
        orderBy: { createdAt: 'asc' },
        select: { id: true, name: true, latitude: true, longitude: true, radiusM: true },
      }),
      isWfhOn(me.id, toDateOnlyUtc(today)),
    ]);

    return {
      today,
      serverTime: new Date().toISOString(),
      record: record ? serializeRecord(record) : null,
      settings,
      offices,
      wfhToday: settings.allowWfh && wfh,
    };
  });

  // ===== Vào ca =====
  app.post(
    '/attendance/check-in',
    { preHandler: [authenticate, requireOrg()], bodyLimit: 1_500_000 },
    async (request, reply) => {
    const me = await findMyEmployee(request.user.sub, orgOf(request).orgId);
    if (!me) {
      return reply.code(404).send({ message: 'Tai khoan chua lien ket ho so nhan vien' });
    }
    if (me.status !== 'ACTIVE') {
      return reply.code(403).send({ message: 'Nhan vien khong o trang thai lam viec' });
    }

    const body = proofSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ message: 'Du lieu cham cong khong hop le' });
    const proof = await evaluateProof(orgOf(request).orgId, body.data);
    if (!proof.ok) return reply.code(400).send({ message: proof.message });

    // Giờ lấy từ MÁY CHỦ, không tin giờ của trình duyệt
    const now = new Date();
    try {
      const record = await prisma.attendanceRecord.create({
        data: {
          employeeId: me.id,
          workDate: toDateOnlyUtc(companyDateString(now)),
          checkInAt: now,
          orgId: orgOf(request).orgId,
          checkInLat: proof.lat,
          checkInLng: proof.lng,
          checkInAccuracy: proof.accuracy,
          checkInPlace: proof.place,
        },
        select: recordSelect,
      });
      if (proof.photo) await savePhoto(orgOf(request).orgId, record.id, 'IN', proof.photo);
      const full = await prisma.attendanceRecord.findUnique({ where: { id: record.id }, select: recordSelect });
      return reply.code(201).send({ record: serializeRecord(full ?? record) });
    } catch (err) {
      // Đã có bản ghi hôm nay (bấm hai lần, hoặc hai request cùng lúc)
      if (isUniqueViolation(err)) {
        return reply.code(409).send({ message: 'Ban da vao ca hom nay' });
      }
      throw err;
    }
  },
  );

  // ===== Ra ca =====
  app.post(
    '/attendance/check-out',
    { preHandler: [authenticate, requireOrg()], bodyLimit: 1_500_000 },
    async (request, reply) => {
    const me = await findMyEmployee(request.user.sub, orgOf(request).orgId);
    if (!me) {
      return reply.code(404).send({ message: 'Tai khoan chua lien ket ho so nhan vien' });
    }

    const body = proofSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ message: 'Du lieu cham cong khong hop le' });
    const proof = await evaluateProof(orgOf(request).orgId, body.data);
    if (!proof.ok) return reply.code(400).send({ message: proof.message });

    const now = new Date();
    const existing = await prisma.attendanceRecord.findUnique({
      where: {
        employeeId_workDate: {
          employeeId: me.id,
          workDate: toDateOnlyUtc(companyDateString(now)),
        },
      },
      select: recordSelect,
    });

    if (!existing) {
      return reply.code(400).send({ message: 'Ban chua vao ca hom nay' });
    }
    if (existing.checkOutAt) {
      return reply.code(409).send({ message: 'Ban da ra ca hom nay' });
    }

    // Điều kiện checkOutAt: null bảo đảm nếu hai request cùng lúc thì chỉ một cái thắng
    const claimed = await prisma.attendanceRecord.updateMany({
      where: { id: existing.id, checkOutAt: null },
      data: {
        checkOutAt: now,
        checkOutLat: proof.lat,
        checkOutLng: proof.lng,
        checkOutAccuracy: proof.accuracy,
        checkOutPlace: proof.place,
      },
    });
    if (claimed.count !== 1) {
      return reply.code(409).send({ message: 'Ban da ra ca hom nay' });
    }
    if (proof.photo) await savePhoto(orgOf(request).orgId, existing.id, 'OUT', proof.photo);
    const full = await prisma.attendanceRecord.findUnique({ where: { id: existing.id }, select: recordSelect });

    return { record: serializeRecord(full ?? { ...existing, checkOutAt: now }) };
  },
  );

  // ===== Lịch sử chấm công của tôi theo tháng =====
  app.get('/attendance/me', { preHandler: [authenticate, requireOrg()] }, async (request, reply) => {
    const parsed = monthQuery.safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send(formatIssues(parsed.error));
    }
    const me = await findMyEmployee(request.user.sub, orgOf(request).orgId);
    if (!me) {
      return reply.code(404).send({ message: 'Tai khoan chua lien ket ho so nhan vien' });
    }

    const month = parsed.data.month ?? companyDateString().slice(0, 7);
    const [year, monthNumber] = month.split('-').map(Number);
    const start = new Date(Date.UTC(year, monthNumber - 1, 1));
    const end = new Date(Date.UTC(year, monthNumber, 1));

    const rows = await prisma.attendanceRecord.findMany({
      where: { employeeId: me.id, workDate: { gte: start, lt: end } },
      orderBy: { workDate: 'desc' },
      select: recordSelect,
    });

    const records = rows.map(serializeRecord);
    const totalMinutes = records.reduce((sum, r) => sum + (r.workedMinutes ?? 0), 0);

    return { month, records, summary: { daysWorked: records.length, totalMinutes } };
  });

  // ===== Bảng chấm công toàn công ty theo ngày (chỉ ADMIN, HR) =====
  app.get(
    '/attendance',
    { preHandler: [authenticate, requireOrg('attendance.view_all', 'attendance.view_team', 'employees.view_all', 'employees.manage')] },
    async (request, reply) => {
      const parsed = dailyQuery.safeParse(request.query);
      if (!parsed.success) {
        return reply.code(400).send(formatIssues(parsed.error));
      }
      const date = parsed.data.date ?? companyDateString();

      // Xem toàn bộ tổ chức, hoặc chỉ nhóm mình quản lý trực tiếp
      const access = orgOf(request);
      const seesAll =
        access.isOwner ||
        access.permissions.has('attendance.view_all') ||
        access.permissions.has('employees.view_all') ||
        access.permissions.has('employees.manage');
      let teamFilter: { managerId: string } | Record<string, never> = {};
      if (!seesAll) {
        const mine = await findMyEmployee(request.user.sub, access.orgId);
        if (!mine) return reply.code(403).send({ message: 'Ban khong co quyen xem muc nay' });
        teamFilter = { managerId: mine.id };
      }

      const [employees, records] = await Promise.all([
        prisma.employee.findMany({
          where: { orgId: access.orgId, status: 'ACTIVE', ...teamFilter },
          orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
          take: 500, // giới hạn an toàn; sẽ phân trang khi công ty lớn hơn
          select: {
            id: true,
            employeeCode: true,
            fullName: true,
            department: { select: { name: true } },
          },
        }),
        prisma.attendanceRecord.findMany({
          where: { workDate: toDateOnlyUtc(date), employee: { orgId: access.orgId, ...teamFilter } },
          select: { employeeId: true, ...recordSelect },
        }),
      ]);

      const byEmployee = new Map(records.map((r) => [r.employeeId, r]));
      const settingsNow = await loadSettings(access.orgId);
      const dayStart = toDateOnlyUtc(date);
      const wfhSet = settingsNow.allowWfh
        ? new Set(
            (await approvedWfhDays(employees.map((e) => e.id), dayStart, new Date(dayStart.getTime() + 86400000))).map(
              (w) => w.employeeId,
            ),
          )
        : new Set<string>();

      const items = employees.map((e) => {
        const record = byEmployee.get(e.id);
        return {
          employeeId: e.id,
          employeeCode: e.employeeCode,
          fullName: e.fullName,
          department: e.department?.name ?? null,
          record: record ? serializeRecord(record) : null,
          wfh: wfhSet.has(e.id),
        };
      });

      const present = items.filter((i) => i.record !== null || i.wfh).length;

      return {
        date,
        summary: { totalEmployees: items.length, present, absent: items.length - present },
        items,
      };
    },
  );
  // ===== Báo cáo chấm công tháng: mỗi nhân viên một dòng (cùng phạm vi xem với bảng theo ngày) =====
  app.get(
    '/attendance/report',
    { preHandler: [authenticate, requireOrg('attendance.view_all', 'attendance.view_team', 'employees.view_all', 'employees.manage')] },
    async (request, reply) => {
      const parsed = monthQuery.safeParse(request.query);
      if (!parsed.success) return reply.code(400).send(formatIssues(parsed.error));
      const month = parsed.data.month ?? companyDateString().slice(0, 7);
      const [y, m] = month.split('-').map(Number);
      const from = new Date(Date.UTC(y, m - 1, 1));
      const to = new Date(Date.UTC(y, m, 1));

      const access = orgOf(request);
      const seesAll =
        access.isOwner ||
        access.permissions.has('attendance.view_all') ||
        access.permissions.has('employees.view_all') ||
        access.permissions.has('employees.manage');
      let teamFilter: { managerId: string } | Record<string, never> = {};
      if (!seesAll) {
        const mine = await findMyEmployee(request.user.sub, access.orgId);
        if (!mine) return reply.code(403).send({ message: 'Ban khong co quyen xem muc nay' });
        teamFilter = { managerId: mine.id };
      }

      const employees = await prisma.employee.findMany({
        where: { orgId: access.orgId, status: 'ACTIVE', ...teamFilter },
        orderBy: [{ employeeCode: 'asc' }],
        take: 1000,
        select: { id: true, employeeCode: true, fullName: true, department: { select: { name: true } } },
      });
      const records = await prisma.attendanceRecord.findMany({
        where: { workDate: { gte: from, lt: to }, employee: { orgId: access.orgId, ...teamFilter } },
        select: { employeeId: true, checkInAt: true, checkOutAt: true },
      });

      const wfhDays = await approvedWfhDays(employees.map((e) => e.id), from, to);
      const wfhCount = new Map<string, number>();
      for (const w of wfhDays) wfhCount.set(w.employeeId, (wfhCount.get(w.employeeId) ?? 0) + 1);
      const byEmp = new Map<string, { days: number; minutes: number; open: number }>();
      for (const r of records) {
        const cur = byEmp.get(r.employeeId) ?? { days: 0, minutes: 0, open: 0 };
        cur.days += 1;
        const mins = workedMinutes(r);
        if (mins === null) cur.open += 1;
        else cur.minutes += mins;
        byEmp.set(r.employeeId, cur);
      }

      return {
        month,
        items: employees.map((e) => {
          const v = byEmp.get(e.id) ?? { days: 0, minutes: 0, open: 0 };
          return {
            employeeCode: e.employeeCode,
            fullName: e.fullName,
            department: e.department?.name ?? null,
            daysWorked: v.days,
            totalMinutes: v.minutes,
            missingCheckout: v.open,
            wfhDays: wfhCount.get(e.id) ?? 0,
          };
        }),
      };
    },
  );

}