import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import { z } from 'zod';
import { recordAudit } from '../../lib/audit.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { companyDateString, toDateOnlyUtc } from '../../config/time.js';
import { prisma } from '../../lib/prisma.js';
import { formatIssues } from '../../lib/validation.js';
import { authenticate } from '../../middlewares/auth.js';
import { orgOf, requireOrg } from '../orgs/access.js';

// ===== Quy định (tạm dùng chung cho mọi nhân viên) =====
const ANNUAL_LEAVE_DAYS = 12; // số ngày phép năm
const MAX_RANGE_DAYS = 60; // một yêu cầu tối đa 60 ngày lịch
const SICK_BACKDATE_DAYS = 7; // nghỉ ốm được xin lùi tối đa 7 ngày
const DAY_MS = 24 * 60 * 60 * 1000;

// ===== Các câu thông báo lỗi (giao diện sẽ đổi sang tiếng Việt có dấu) =====
const MSG = {
  noProfile: 'Tai khoan chua lien ket ho so nhan vien',
  notActive: 'Nhan vien khong o trang thai lam viec',
  endBeforeStart: 'Ngay ket thuc phai sau hoac bang ngay bat dau',
  tooLong: 'Khoang nghi toi da 60 ngay',
  pastDate: 'Khong the xin nghi cho ngay da qua',
  sickBackdate: 'Nghi om chi duoc xin lui toi da 7 ngay',
  noWorkingDay: 'Khoang thoi gian khong co ngay lam viec',
  overlap: 'Khoang thoi gian trung voi yeu cau nghi phep khac',
  notEnough: 'So ngay phep nam con lai khong du',
  notFound: 'Khong tim thay yeu cau',
  onlyPending: 'Chi huy duoc yeu cau dang cho duyet',
  alreadyDecided: 'Yeu cau nay da duoc xu ly',
  selfApprove: 'Ban khong the tu duyet yeu cau cua chinh minh',
  notManager: 'Ban khong phai nguoi quan ly truc tiep cua nhan vien nay',
  needReason: 'Vui long nhap ly do tu choi',
} as const;

const idParams = z.object({ id: z.string().uuid() });

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngay phai co dang YYYY-MM-DD')
  .refine((s) => {
    const d = toDateOnlyUtc(s);
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
  }, 'Ngay khong ton tai');

const createSchema = z.object({
  type: z.enum(['ANNUAL', 'SICK', 'UNPAID']),
  startDate: dateString,
  endDate: dateString,
  reason: z.string().trim().max(500).nullable().optional(),
});

const decisionSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  note: z.string().trim().max(500).nullable().optional(),
});

const yearQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100).optional() });

const approvalsQuery = z.object({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']).default('PENDING'),
});

// ===== Dữ liệu trả về =====
const requestSelect = {
  id: true,
  type: true,
  startDate: true,
  endDate: true,
  days: true,
  reason: true,
  status: true,
  decidedAt: true,
  decisionNote: true,
  createdAt: true,
  employee: {
    select: {
      id: true,
      employeeCode: true,
      fullName: true,
      department: { select: { name: true } },
    },
  },
  decidedBy: { select: { email: true } },
} as const;

type RequestRow = Prisma.LeaveRequestGetPayload<{ select: typeof requestSelect }>;

const toDay = (d: Date) => d.toISOString().slice(0, 10);

function serialize(r: RequestRow) {
  return {
    id: r.id,
    type: r.type,
    startDate: toDay(r.startDate),
    endDate: toDay(r.endDate),
    days: r.days,
    reason: r.reason,
    status: r.status,
    decidedAt: r.decidedAt ? r.decidedAt.toISOString() : null,
    decisionNote: r.decisionNote,
    decidedBy: r.decidedBy?.email ?? null,
    createdAt: r.createdAt.toISOString(),
    employee: {
      id: r.employee.id,
      employeeCode: r.employee.employeeCode,
      fullName: r.employee.fullName,
      department: r.employee.department?.name ?? null,
    },
  };
}

// Đếm số ngày làm việc (mặc định thứ Hai đến thứ Sáu) từ start đến end, tính cả hai đầu
function countWeekdays(start: Date, end: Date, workSaturday = false): number {
  let count = 0;
  for (let t = start.getTime(); t <= end.getTime(); t += DAY_MS) {
    const day = new Date(t).getUTCDay(); // 0 = Chủ nhật, 6 = thứ Bảy
    if (day !== 0 && (day !== 6 || workSaturday)) count += 1;
  }
  return count;
}

// Hồ sơ nhân viên gắn với tài khoản đang đăng nhập
function findMyEmployee(userId: string, orgId: string) {
  return prisma.employee.findFirst({
    where: { userId, orgId },
    select: { id: true, status: true },
  });
}

// Số dư phép năm: đã dùng (đã duyệt) và đang giữ chỗ (chờ duyệt), tính theo năm của ngày bắt đầu
async function annualBalance(employeeId: string, year: number) {
  const rows = await prisma.leaveRequest.findMany({
    where: {
      employeeId,
      type: 'ANNUAL',
      status: { in: ['APPROVED', 'PENDING'] },
      startDate: { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) },
    },
    select: { status: true, days: true },
  });

  let used = 0;
  let pending = 0;
  for (const row of rows) {
    if (row.status === 'APPROVED') used += row.days;
    else pending += row.days;
  }

  return {
    year,
    entitlement: ANNUAL_LEAVE_DAYS,
    used,
    pending,
    remaining: ANNUAL_LEAVE_DAYS - used - pending,
  };
}

export async function leaveRoutes(app: FastifyInstance) {
  // Chỉ MANAGER, HR, ADMIN được vào nhóm duyệt đơn
  const approverGuard = {
    preHandler: [authenticate, requireOrg('leave.approve_team', 'leave.approve_all')],
  };

  // ===== Số ngày phép của tôi =====
  app.get('/leave/balance', { preHandler: [authenticate, requireOrg()] }, async (request, reply) => {
    const parsed = yearQuery.safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send(formatIssues(parsed.error));
    }
    const me = await findMyEmployee(request.user.sub, orgOf(request).orgId);
    if (!me) {
      return reply.code(404).send({ message: MSG.noProfile });
    }

    const year = parsed.data.year ?? Number(companyDateString().slice(0, 4));
    return annualBalance(me.id, year);
  });

  // ===== Danh sách yêu cầu của tôi (mới nhất trước) =====
  app.get('/leave/me', { preHandler: [authenticate, requireOrg()] }, async (request, reply) => {
    const me = await findMyEmployee(request.user.sub, orgOf(request).orgId);
    if (!me) {
      return reply.code(404).send({ message: MSG.noProfile });
    }

    const rows = await prisma.leaveRequest.findMany({
      where: { employeeId: me.id },
      orderBy: [{ createdAt: 'desc' }],
      take: 100,
      select: requestSelect,
    });

    return { requests: rows.map(serialize) };
  });

  // ===== Gửi yêu cầu nghỉ =====
  app.post('/leave/requests', { preHandler: [authenticate, requireOrg()] }, async (request, reply) => {
    const parsed = createSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send(formatIssues(parsed.error));
    }
    const { type, reason } = parsed.data;

    const me = await findMyEmployee(request.user.sub, orgOf(request).orgId);
    if (!me) {
      return reply.code(404).send({ message: MSG.noProfile });
    }
    if (me.status !== 'ACTIVE') {
      return reply.code(403).send({ message: MSG.notActive });
    }

    const start = toDateOnlyUtc(parsed.data.startDate);
    const end = toDateOnlyUtc(parsed.data.endDate);

    if (end.getTime() < start.getTime()) {
      return reply.code(400).send({ message: MSG.endBeforeStart });
    }
    const rangeDays = Math.round((end.getTime() - start.getTime()) / DAY_MS) + 1;
    if (rangeDays > MAX_RANGE_DAYS) {
      return reply.code(400).send({ message: MSG.tooLong });
    }

    // Ngày bắt đầu không được ở quá khứ (riêng nghỉ ốm được lùi tối đa 7 ngày)
    const today = toDateOnlyUtc(companyDateString());
    const earliest =
      type === 'SICK' ? new Date(today.getTime() - SICK_BACKDATE_DAYS * DAY_MS) : today;
    if (start.getTime() < earliest.getTime()) {
      return reply
        .code(400)
        .send({ message: type === 'SICK' ? MSG.sickBackdate : MSG.pastDate });
    }

    // Số ngày tính ở Backend, không tin con số từ trình duyệt
    const salary = await prisma.salaryProfile.findUnique({
      where: { employeeId: me.id },
      select: { workSaturday: true },
    });
    const days = countWeekdays(start, end, salary?.workSaturday ?? false);
    if (days === 0) {
      return reply.code(400).send({ message: MSG.noWorkingDay });
    }

    // Không trùng với yêu cầu khác đang chờ hoặc đã duyệt
    const overlap = await prisma.leaveRequest.findFirst({
      where: {
        employeeId: me.id,
        status: { in: ['PENDING', 'APPROVED'] },
        startDate: { lte: end },
        endDate: { gte: start },
      },
      select: { id: true },
    });
    if (overlap) {
      return reply.code(409).send({ message: MSG.overlap });
    }

    // Phép năm: không được xin quá số ngày còn lại
    if (type === 'ANNUAL') {
      const balance = await annualBalance(me.id, start.getUTCFullYear());
      if (days > balance.remaining) {
        return reply.code(400).send({ message: MSG.notEnough });
      }
    }

    const created = await prisma.leaveRequest.create({
      data: {
        employeeId: me.id,
        type,
        startDate: start,
        endDate: end,
        days,
        reason: reason && reason.length > 0 ? reason : null,
        // Chủ sở hữu là cấp cao nhất, không có ai duyệt: đơn được ghi nhận ngay
        ...(orgOf(request).isOwner
          ? {
              status: 'APPROVED' as const,
              decidedByUserId: request.user.sub,
              decidedAt: new Date(),
              decisionNote: 'Chủ sở hữu tự quyết định',
            }
          : {}),
      },
      select: requestSelect,
    });

    return reply.code(201).send({ request: serialize(created) });
  });

  // ===== Hủy yêu cầu của chính mình (chỉ khi đang chờ duyệt) =====
  app.post('/leave/requests/:id/cancel', { preHandler: [authenticate, requireOrg()] }, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }
    const me = await findMyEmployee(request.user.sub, orgOf(request).orgId);
    if (!me) {
      return reply.code(404).send({ message: MSG.noProfile });
    }

    const existing = await prisma.leaveRequest.findUnique({
      where: { id: params.data.id, employee: { orgId: orgOf(request).orgId } },
      select: { employeeId: true, status: true },
    });
    // Yêu cầu của người khác thì báo "không tìm thấy" (không tiết lộ là có tồn tại)
    if (!existing || existing.employeeId !== me.id) {
      return reply.code(404).send({ message: MSG.notFound });
    }
    if (existing.status !== 'PENDING') {
      return reply.code(409).send({ message: MSG.onlyPending });
    }

    // Điều kiện status: PENDING bảo đảm không hủy nhầm đơn vừa được duyệt
    const claimed = await prisma.leaveRequest.updateMany({
      where: { id: params.data.id, status: 'PENDING' },
      data: { status: 'CANCELLED' },
    });
    if (claimed.count !== 1) {
      return reply.code(409).send({ message: MSG.onlyPending });
    }

    return reply.code(204).send();
  });

  // ===== Hộp thư duyệt: các yêu cầu tôi được quyền xử lý =====
  app.get('/leave/approvals', approverGuard, async (request, reply) => {
    const parsed = approvalsQuery.safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send(formatIssues(parsed.error));
    }
    const { status } = parsed.data;

    const me = await findMyEmployee(request.user.sub, orgOf(request).orgId); // ADMIN gốc có thể chưa có hồ sơ
    const access = orgOf(request);
    const canAll = access.isOwner || access.permissions.has('leave.approve_all');
    const where: Prisma.LeaveRequestWhereInput = { status, employee: { orgId: access.orgId } };

    if (!canAll) {
      if (!me) {
        return reply.code(404).send({ message: MSG.noProfile });
      }
      // Quản lý chỉ thấy yêu cầu của nhân viên mà mình quản lý trực tiếp
      where.employee = { orgId: access.orgId, managerId: me.id };
    }
    // Không ai thấy yêu cầu của chính mình trong hộp thư duyệt
    if (me) {
      where.NOT = { employeeId: me.id };
    }

    const orderBy: Prisma.LeaveRequestOrderByWithRelationInput[] =
      status === 'PENDING'
        ? [{ startDate: 'asc' }, { createdAt: 'asc' }] // ngày nghỉ gần nhất lên đầu
        : [{ createdAt: 'desc' }];

    const rows = await prisma.leaveRequest.findMany({
      where,
      orderBy,
      take: 200,
      select: requestSelect,
    });

    return { requests: rows.map(serialize) };
  });

  // ===== Báo cáo nghỉ phép theo tháng (mọi trạng thái; cùng phạm vi với hộp thư duyệt) =====
  app.get('/leave/report', approverGuard, async (request, reply) => {
    const parsed = z
      .object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional() })
      .safeParse(request.query);
    if (!parsed.success) return reply.code(400).send(formatIssues(parsed.error));
    const month = parsed.data.month ?? companyDateString().slice(0, 7);
    const [y, m] = month.split('-').map(Number);

    const access = orgOf(request);
    const me = await findMyEmployee(request.user.sub, access.orgId);
    const canAll = access.isOwner || access.permissions.has('leave.approve_all');
    const where: Prisma.LeaveRequestWhereInput = {
      employee: { orgId: access.orgId },
      startDate: { gte: new Date(Date.UTC(y, m - 1, 1)), lt: new Date(Date.UTC(y, m, 1)) },
    };
    if (!canAll) {
      if (!me) return reply.code(404).send({ message: MSG.noProfile });
      where.employee = { orgId: access.orgId, managerId: me.id };
    }

    const rows = await prisma.leaveRequest.findMany({
      where,
      orderBy: [{ startDate: 'asc' }, { createdAt: 'asc' }],
      take: 2000,
      select: requestSelect,
    });
    return { month, requests: rows.map(serialize) };
  });

  // ===== Duyệt hoặc từ chối =====
  app.post('/leave/requests/:id/decision', approverGuard, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }
    const parsed = decisionSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send(formatIssues(parsed.error));
    }
    const { decision } = parsed.data;
    const note = parsed.data.note && parsed.data.note.length > 0 ? parsed.data.note : null;

    // Từ chối bắt buộc có lý do
    if (decision === 'REJECTED' && (!note || note.length < 3)) {
      return reply.code(400).send({ message: MSG.needReason });
    }

    const existing = await prisma.leaveRequest.findUnique({
      where: { id: params.data.id, employee: { orgId: orgOf(request).orgId } },
      select: { id: true, status: true, employee: { select: { id: true, managerId: true } } },
    });
    if (!existing) {
      return reply.code(404).send({ message: MSG.notFound });
    }

    const me = await findMyEmployee(request.user.sub, orgOf(request).orgId);

    // Phân quyền theo từng dòng dữ liệu
    if (me && existing.employee.id === me.id) {
      return reply.code(403).send({ message: MSG.selfApprove });
    }
    const canAllDecide = orgOf(request).isOwner || orgOf(request).permissions.has('leave.approve_all');
    if (!canAllDecide && (!me || existing.employee.managerId !== me.id)) {
      return reply.code(403).send({ message: MSG.notManager });
    }
    if (existing.status !== 'PENDING') {
      return reply.code(409).send({ message: MSG.alreadyDecided });
    }

    // Điều kiện status: PENDING bảo đảm hai người cùng bấm thì chỉ một người thắng
    const claimed = await prisma.leaveRequest.updateMany({
      where: { id: existing.id, status: 'PENDING' },
      data: {
        status: decision,
        decidedByUserId: request.user.sub,
        decidedAt: new Date(),
        decisionNote: note,
      },
    });
    if (claimed.count !== 1) {
      return reply.code(409).send({ message: MSG.alreadyDecided });
    }
        await recordAudit(request, {
      action: decision === 'APPROVED' ? 'LEAVE_APPROVED' : 'LEAVE_REJECTED',
      entityType: 'LeaveRequest',
      entityId: existing.id,
      summary: decision === 'APPROVED' ? 'Duyệt yêu cầu nghỉ phép' : 'Từ chối yêu cầu nghỉ phép',
    });
    const row = await prisma.leaveRequest.findUniqueOrThrow({
      where: { id: existing.id },
      select: requestSelect,
    });
    return { request: serialize(row) };
  });
}