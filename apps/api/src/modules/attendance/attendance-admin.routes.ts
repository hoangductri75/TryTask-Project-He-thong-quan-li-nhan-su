import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import { z } from 'zod';
import { companyDateString, toDateOnlyUtc } from '../../config/time.js';
import { recordAudit } from '../../lib/audit.js';
import { prisma } from '../../lib/prisma.js';
import { formatIssues } from '../../lib/validation.js';
import { authenticate } from '../../middlewares/auth.js';
import { orgOf, requireOrg } from '../orgs/access.js';
import { PHOTO_DIR, loadSettings } from './attendance-rules.js';

const idParams = z.object({ id: z.string().uuid() });
const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = toDateOnlyUtc(s);
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
  });

const MAX_OFFICES = 20;
const MAX_WFH_DAYS = 31;
const DAY_MS = 24 * 60 * 60 * 1000;

const settingsBody = z.object({
  requireLocation: z.boolean(),
  requirePhoto: z.boolean(),
  allowWfh: z.boolean(),
});
const officeBody = z.object({
  name: z.string().trim().min(1).max(100),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  radiusM: z.number().int().min(20).max(1000).default(100),
});
const wfhBody = z.object({
  startDate: dateString,
  endDate: dateString,
  reason: z.string().trim().max(500).nullable().optional(),
});
const decisionBody = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  note: z.string().trim().max(500).nullable().optional(),
});
const statusQuery = z.object({ status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).default('PENDING') });

const wfhSelect = {
  id: true,
  startDate: true,
  endDate: true,
  reason: true,
  status: true,
  decidedAt: true,
  decisionNote: true,
  createdAt: true,
  employee: { select: { id: true, employeeCode: true, fullName: true, managerId: true, department: { select: { name: true } } } },
} as const;

type WfhRow = {
  id: string;
  startDate: Date;
  endDate: Date;
  reason: string | null;
  status: string;
  decidedAt: Date | null;
  decisionNote: string | null;
  createdAt: Date;
  employee: { id: string; employeeCode: string; fullName: string; department: { name: string } | null };
};

function serializeWfh(r: WfhRow) {
  return {
    id: r.id,
    startDate: r.startDate.toISOString().slice(0, 10),
    endDate: r.endDate.toISOString().slice(0, 10),
    days: Math.round((r.endDate.getTime() - r.startDate.getTime()) / DAY_MS) + 1,
    reason: r.reason,
    status: r.status,
    decidedAt: r.decidedAt ? r.decidedAt.toISOString() : null,
    decisionNote: r.decisionNote,
    createdAt: r.createdAt.toISOString(),
    employee: {
      id: r.employee.id,
      employeeCode: r.employee.employeeCode,
      fullName: r.employee.fullName,
      department: r.employee.department?.name ?? null,
    },
  };
}

export async function attendanceAdminRoutes(app: FastifyInstance) {
  // Quản lý trở lên mới chỉnh cài đặt chấm công và văn phòng
  const manage = {
    preHandler: [authenticate, requireOrg('attendance.view_team', 'attendance.view_all', 'employees.manage')],
  };
  const member = { preHandler: [authenticate, requireOrg()] };
  const approver = { preHandler: [authenticate, requireOrg('leave.approve_team', 'leave.approve_all')] };

  const myEmployee = (userId: string, orgId: string) =>
    prisma.employee.findFirst({
      where: { userId, orgId },
      select: { id: true, status: true, managerId: true, userId: true, fullName: true },
    });

  // ===== Cài đặt + danh sách văn phòng (ai trong tổ chức cũng xem được để hiện đúng giao diện) =====
  app.get('/attendance/settings', member, async (request) => {
    const orgId = orgOf(request).orgId;
    const [settings, offices] = await Promise.all([
      loadSettings(orgId),
      prisma.officeLocation.findMany({
        where: { orgId },
        orderBy: { createdAt: 'asc' },
        select: { id: true, name: true, latitude: true, longitude: true, radiusM: true },
      }),
    ]);
    return { settings, offices };
  });

  app.put('/attendance/settings', manage, async (request, reply) => {
    const parsed = settingsBody.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send(formatIssues(parsed.error));
    const orgId = orgOf(request).orgId;
    if (parsed.data.requireLocation && (await prisma.officeLocation.count({ where: { orgId } })) === 0) {
      return reply.code(400).send({ message: 'Can dat it nhat mot vi tri van phong truoc khi bat kiem tra vi tri' });
    }
    await prisma.attendanceSetting.upsert({
      where: { orgId },
      create: { orgId, ...parsed.data },
      update: parsed.data,
    });
    await recordAudit(request, {
      action: 'ATTENDANCE_SETTINGS_CHANGED',
      entityType: 'AttendanceSetting',
      entityId: orgId,
      summary: `Kiểm tra vị trí: ${parsed.data.requireLocation ? 'bật' : 'tắt'}; chụp ảnh: ${parsed.data.requirePhoto ? 'bật' : 'tắt'}; làm tại nhà: ${parsed.data.allowWfh ? 'bật' : 'tắt'}`,
    });
    return { settings: parsed.data };
  });

  // ===== Văn phòng (nhiều cơ sở) =====
  app.post('/attendance/offices', manage, async (request, reply) => {
    const parsed = officeBody.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send(formatIssues(parsed.error));
    const orgId = orgOf(request).orgId;
    if ((await prisma.officeLocation.count({ where: { orgId } })) >= MAX_OFFICES) {
      return reply.code(409).send({ message: 'Toi da 20 vi tri van phong' });
    }
    const office = await prisma.officeLocation.create({
      data: { orgId, ...parsed.data },
      select: { id: true, name: true, latitude: true, longitude: true, radiusM: true },
    });
    await recordAudit(request, {
      action: 'OFFICE_CREATED',
      entityType: 'OfficeLocation',
      entityId: office.id,
      summary: `Thêm vị trí văn phòng "${office.name}"`,
    });
    return reply.code(201).send({ office });
  });

  app.put('/attendance/offices/:id', manage, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    const parsed = officeBody.safeParse(request.body);
    if (!params.success || !parsed.success) return reply.code(400).send({ message: 'Du lieu khong hop le' });
    const orgId = orgOf(request).orgId;
    const found = await prisma.officeLocation.findFirst({ where: { id: params.data.id, orgId }, select: { id: true } });
    if (!found) return reply.code(404).send({ message: 'Khong tim thay van phong' });
    const office = await prisma.officeLocation.update({
      where: { id: found.id },
      data: parsed.data,
      select: { id: true, name: true, latitude: true, longitude: true, radiusM: true },
    });
    await recordAudit(request, {
      action: 'OFFICE_UPDATED',
      entityType: 'OfficeLocation',
      entityId: office.id,
      summary: `Sửa vị trí văn phòng "${office.name}"`,
    });
    return { office };
  });

  app.delete('/attendance/offices/:id', manage, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID khong hop le' });
    const orgId = orgOf(request).orgId;
    const found = await prisma.officeLocation.findFirst({ where: { id: params.data.id, orgId }, select: { id: true, name: true } });
    if (!found) return reply.code(404).send({ message: 'Khong tim thay van phong' });
    const settings = await loadSettings(orgId);
    if (settings.requireLocation && (await prisma.officeLocation.count({ where: { orgId } })) <= 1) {
      return reply.code(409).send({ message: 'Dang bat kiem tra vi tri, khong the xoa van phong cuoi cung' });
    }
    await prisma.officeLocation.delete({ where: { id: found.id } });
    await recordAudit(request, {
      action: 'OFFICE_DELETED',
      entityType: 'OfficeLocation',
      entityId: found.id,
      summary: `Xóa vị trí văn phòng "${found.name}"`,
    });
    return reply.code(204).send();
  });

  // ===== Xem ảnh chấm công: chính chủ, hoặc quản lý của người đó, hoặc người xem được mọi chấm công =====
  app.get('/attendance/photos/:id', member, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID khong hop le' });
    const access = orgOf(request);
    const photo = await prisma.attendancePhoto.findFirst({
      where: { id: params.data.id, orgId: access.orgId },
      select: { filePath: true, record: { select: { employee: { select: { userId: true, managerId: true } } } } },
    });
    if (!photo) return reply.code(404).send({ message: 'Khong tim thay anh' });

    const me = await myEmployee(request.user.sub, access.orgId);
    const owner = photo.record.employee.userId === request.user.sub;
    const seesAll =
      access.isOwner ||
      access.permissions.has('attendance.view_all') ||
      access.permissions.has('employees.view_all') ||
      access.permissions.has('employees.manage');
    const isManager = !!me && photo.record.employee.managerId === me.id;
    if (!owner && !seesAll && !isManager) return reply.code(403).send({ message: 'Ban khong co quyen xem anh nay' });

    const full = path.join(PHOTO_DIR, path.basename(photo.filePath));
    try {
      await stat(full);
    } catch {
      return reply.code(404).send({ message: 'Anh da het han luu tru' });
    }
    reply.header('Content-Type', 'image/jpeg');
    reply.header('Cache-Control', 'private, max-age=300');
    reply.header('X-Content-Type-Options', 'nosniff');
    return reply.send(createReadStream(full));
  });

  // ===== Làm việc tại nhà =====
  app.post('/wfh/requests', member, async (request, reply) => {
    const parsed = wfhBody.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send(formatIssues(parsed.error));
    const access = orgOf(request);
    const settings = await loadSettings(access.orgId);
    if (!settings.allowWfh) return reply.code(403).send({ message: 'To chuc chua bat tinh nang lam viec tai nha' });
    const me = await myEmployee(request.user.sub, access.orgId);
    if (!me) return reply.code(404).send({ message: 'Tai khoan chua lien ket ho so nhan vien' });
    if (me.status !== 'ACTIVE') return reply.code(403).send({ message: 'Nhan vien khong o trang thai lam viec' });

    const start = toDateOnlyUtc(parsed.data.startDate);
    const end = toDateOnlyUtc(parsed.data.endDate);
    if (end.getTime() < start.getTime()) return reply.code(400).send({ message: 'Ngay ket thuc phai sau hoac bang ngay bat dau' });
    if ((end.getTime() - start.getTime()) / DAY_MS + 1 > MAX_WFH_DAYS) {
      return reply.code(400).send({ message: 'Moi lan dang ky toi da 31 ngay' });
    }
    if (start.getTime() < toDateOnlyUtc(companyDateString()).getTime()) {
      return reply.code(400).send({ message: 'Khong the dang ky cho ngay da qua' });
    }
    const overlap = await prisma.wfhRequest.count({
      where: { employeeId: me.id, status: { in: ['PENDING', 'APPROVED'] }, startDate: { lte: end }, endDate: { gte: start } },
    });
    if (overlap > 0) return reply.code(409).send({ message: 'Khoang thoi gian trung voi dang ky lam tai nha khac' });

    // Người đứng đầu (không có quản lý trực tiếp) thì tự động được duyệt
    const auto = access.isOwner && me.managerId === null;
    const row = await prisma.wfhRequest.create({
      data: {
        orgId: access.orgId,
        employeeId: me.id,
        startDate: start,
        endDate: end,
        reason: parsed.data.reason && parsed.data.reason.length > 0 ? parsed.data.reason : null,
        status: auto ? 'APPROVED' : 'PENDING',
        decidedAt: auto ? new Date() : null,
        decidedByUserId: auto ? request.user.sub : null,
      },
      select: wfhSelect,
    });

    if (!auto && me.managerId) {
      const manager = await prisma.employee.findUnique({ where: { id: me.managerId }, select: { userId: true } });
      if (manager?.userId) {
        await prisma.notification
          .create({
            data: {
              userId: manager.userId,
              orgId: access.orgId,
              type: 'WFH_REQUEST',
              title: `${me.fullName} xin làm việc tại nhà (${parsed.data.startDate} - ${parsed.data.endDate})`,
            },
          })
          .catch(() => undefined);
      }
    }
    return reply.code(201).send({ request: serializeWfh(row) });
  });

  app.get('/wfh/me', member, async (request, reply) => {
    const access = orgOf(request);
    const me = await myEmployee(request.user.sub, access.orgId);
    if (!me) return reply.code(404).send({ message: 'Tai khoan chua lien ket ho so nhan vien' });
    const rows = await prisma.wfhRequest.findMany({
      where: { employeeId: me.id },
      orderBy: { startDate: 'desc' },
      take: 50,
      select: wfhSelect,
    });
    return { requests: rows.map(serializeWfh) };
  });

  app.post('/wfh/requests/:id/cancel', member, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID khong hop le' });
    const access = orgOf(request);
    const me = await myEmployee(request.user.sub, access.orgId);
    if (!me) return reply.code(404).send({ message: 'Tai khoan chua lien ket ho so nhan vien' });
    const row = await prisma.wfhRequest.findFirst({ where: { id: params.data.id, employeeId: me.id }, select: { id: true, status: true, endDate: true } });
    if (!row) return reply.code(404).send({ message: 'Khong tim thay dang ky' });
    if (!['PENDING', 'APPROVED'].includes(row.status) || row.endDate.getTime() < toDateOnlyUtc(companyDateString()).getTime()) {
      return reply.code(409).send({ message: 'Khong the huy dang ky nay' });
    }
    await prisma.wfhRequest.update({ where: { id: row.id }, data: { status: 'CANCELLED' } });
    return reply.code(204).send();
  });

  // ===== Hộp thư duyệt (cùng phạm vi với duyệt nghỉ phép) =====
  app.get('/wfh/approvals', approver, async (request, reply) => {
    const parsed = statusQuery.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send(formatIssues(parsed.error));
    const access = orgOf(request);
    const me = await myEmployee(request.user.sub, access.orgId);
    const canAll = access.isOwner || access.permissions.has('leave.approve_all');
    const where: Record<string, unknown> = { status: parsed.data.status, employee: { orgId: access.orgId } };
    if (!canAll) {
      if (!me) return reply.code(404).send({ message: 'Tai khoan chua lien ket ho so nhan vien' });
      where.employee = { orgId: access.orgId, managerId: me.id };
    }
    if (me) where.NOT = { employeeId: me.id };
    const rows = await prisma.wfhRequest.findMany({
      where,
      orderBy: parsed.data.status === 'PENDING' ? [{ startDate: 'asc' }] : [{ createdAt: 'desc' }],
      take: 200,
      select: wfhSelect,
    });
    return { requests: rows.map(serializeWfh) };
  });

  app.post('/wfh/requests/:id/decision', approver, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    const parsed = decisionBody.safeParse(request.body);
    if (!params.success || !parsed.success) return reply.code(400).send({ message: 'Du lieu khong hop le' });
    const note = parsed.data.note && parsed.data.note.length > 0 ? parsed.data.note : null;
    if (parsed.data.decision === 'REJECTED' && (!note || note.length < 3)) {
      return reply.code(400).send({ message: 'Vui long nhap ly do tu choi' });
    }
    const access = orgOf(request);
    const row = await prisma.wfhRequest.findFirst({
      where: { id: params.data.id, orgId: access.orgId },
      select: { id: true, status: true, employee: { select: { id: true, managerId: true, userId: true, fullName: true } } },
    });
    if (!row) return reply.code(404).send({ message: 'Khong tim thay dang ky' });
    const me = await myEmployee(request.user.sub, access.orgId);
    if (me && row.employee.id === me.id) return reply.code(403).send({ message: 'Ban khong the tu duyet yeu cau cua chinh minh' });
    const canAll = access.isOwner || access.permissions.has('leave.approve_all');
    if (!canAll && (!me || row.employee.managerId !== me.id)) {
      return reply.code(403).send({ message: 'Ban khong phai nguoi quan ly truc tiep cua nhan vien nay' });
    }
    if (row.status !== 'PENDING') return reply.code(409).send({ message: 'Yeu cau nay da duoc xu ly' });

    const claimed = await prisma.wfhRequest.updateMany({
      where: { id: row.id, status: 'PENDING' },
      data: { status: parsed.data.decision, decidedAt: new Date(), decidedByUserId: request.user.sub, decisionNote: note },
    });
    if (claimed.count !== 1) return reply.code(409).send({ message: 'Yeu cau nay da duoc xu ly' });

    if (row.employee.userId) {
      await prisma.notification
        .create({
          data: {
            userId: row.employee.userId,
            orgId: access.orgId,
            type: 'WFH_DECISION',
            title:
              parsed.data.decision === 'APPROVED'
                ? 'Đăng ký làm việc tại nhà của bạn đã được duyệt'
                : 'Đăng ký làm việc tại nhà của bạn bị từ chối',
          },
        })
        .catch(() => undefined);
    }
    await recordAudit(request, {
      action: parsed.data.decision === 'APPROVED' ? 'WFH_APPROVED' : 'WFH_REJECTED',
      entityType: 'WfhRequest',
      entityId: row.id,
      summary: `${parsed.data.decision === 'APPROVED' ? 'Duyệt' : 'Từ chối'} làm việc tại nhà của ${row.employee.fullName}`,
    });
    return reply.code(204).send();
  });
}
