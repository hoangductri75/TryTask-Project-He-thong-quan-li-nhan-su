import '@fastify/multipart';
import { createReadStream } from 'node:fs';
import { rm, stat } from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import '@fastify/jwt';
import { z } from 'zod';
import type { Prisma } from '../../generated/prisma/client.js';
import { companyDateString, toDateOnlyUtc } from '../../config/time.js';
import { recordAudit } from '../../lib/audit.js';
import { prisma } from '../../lib/prisma.js';
import { formatIssues } from '../../lib/validation.js';
import { authenticate } from '../../middlewares/auth.js';
import { orgOf, requireOrg } from '../orgs/access.js';
import { UPLOAD_ROOT } from '../billing/support-files.js';
import { storeFile } from '../chat/chat.routes.js';
import { STORAGE_FULL_MESSAGE, hasRoomFor } from '../../lib/storage-quota.js';

// ===== Các câu thông báo lỗi (giao diện sẽ đổi sang tiếng Việt có dấu) =====
const MSG = {
  noProfile: 'Tai khoan chua lien ket ho so nhan vien',
  notFound: 'Khong tim thay cong viec',
  noEdit: 'Ban khong co quyen sua cong viec nay',
  noStatus: 'Ban khong co quyen doi trang thai cong viec nay',
  noDelete: 'Ban khong co quyen xoa cong viec nay',
  noView: 'Ban khong co quyen xem muc nay',
  assigneeNotFound: 'Nguoi duoc giao khong ton tai',
  assigneeInactive: 'Nguoi duoc giao khong o trang thai lam viec',
  cannotAssign: 'Ban khong duoc giao viec cho nguoi nay',
  pastDue: 'Han chot khong the o trong qua khu',
  approverNotFound: 'Nguoi phe duyet khong ton tai',
  approverInvalid: 'Ban khong chon duoc nguoi nay lam nguoi phe duyet',
  approverSelf: 'Khong the tu phe duyet cong viec cua chinh minh',
  noDecide: 'Ban khong phai nguoi phe duyet hoac cong viec khong cho duyet',
  waitingApproval: 'Cong viec dang cho phe duyet, chua the thuc hien',
  rejectedApproval: 'Cong viec da bi tu choi phe duyet',
} as const;

const STATUS_TEXT = {
  TODO: 'Cần làm',
  IN_PROGRESS: 'Đang làm',
  REVIEW: 'Chờ duyệt',
  DONE: 'Hoàn thành',
} as const;

const TASK_DIR = path.join(UPLOAD_ROOT, 'tasks');
const MAX_ATTACHMENTS = 10;
const fileParams = z.object({ fileId: z.string().uuid() });

const idParams = z.object({ id: z.string().uuid() });

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngay phai co dang YYYY-MM-DD')
  .refine((s) => {
    const d = toDateOnlyUtc(s);
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
  }, 'Ngay khong ton tai');

const statusEnum = z.enum(['TODO', 'IN_PROGRESS', 'REVIEW', 'DONE']);
const priorityEnum = z.enum(['LOW', 'MEDIUM', 'HIGH']);

const taskBody = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).nullable().optional(),
  priority: priorityEnum.optional(),
  dueDate: dateString.nullable().optional(),
  assigneeId: z.string().uuid().nullable().optional(),
  approverId: z.string().uuid().nullable().optional(),
});

const createSchema = taskBody;
const updateSchema = taskBody.partial();
const statusSchema = z.object({ status: statusEnum });
const decisionSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  note: z.string().trim().max(500).optional(),
});
const commentSchema = z.object({ content: z.string().trim().min(1).max(1000) });

const listQuery = z.object({
  view: z.enum(['MINE', 'TEAM', 'ALL', 'APPROVAL']).default('MINE'),
  status: statusEnum.optional(),
});

// ===== Dữ liệu trả về =====
const taskSelect = {
  id: true,
  title: true,
  description: true,
  status: true,
  priority: true,
  dueDate: true,
  completedAt: true,
  createdAt: true,
  approvalStatus: true,
  approvalNote: true,
  approvalAt: true,
  approver: { select: { id: true, fullName: true, employeeCode: true, userId: true } },
  creatorUserId: true,
  creator: { select: { email: true, employees: { select: { fullName: true }, take: 1 } } },
  assignee: {
    select: { id: true, fullName: true, employeeCode: true, managerId: true, userId: true },
  },
} as const;

type TaskRow = Prisma.TaskGetPayload<{ select: typeof taskSelect }>;

const commentSelect = {
  id: true,
  content: true,
  createdAt: true,
  author: { select: { email: true, employees: { select: { fullName: true }, take: 1 } } },
} as const;

type Ctx = {
  userId: string;
  orgId: string;
  isPrivileged: boolean; // chủ sở hữu hoặc có quyền quản lý nhân viên
  isManager: boolean; // quản lý nhóm
  employeeId: string | null;
};

const isPrivileged = (ctx: Ctx) => ctx.isPrivileged;

async function getCtx(request: FastifyRequest): Promise<Ctx> {
  const userId = request.user.sub;
  const access = orgOf(request);
  const me = await prisma.employee.findFirst({
    where: { userId, orgId: access.orgId },
    select: { id: true },
  });
  const privileged = access.isOwner || access.permissions.has('tasks.view_all');
  const manager =
    privileged || access.permissions.has('tasks.view_team');
  return { userId, orgId: access.orgId, isPrivileged: privileged, isManager: manager, employeeId: me?.id ?? null };
}

// Quyền của người đang gọi đối với một công việc cụ thể
function flags(t: TaskRow, ctx: Ctx) {
  const isCreator = t.creatorUserId === ctx.userId;
  const isAssignee = ctx.employeeId !== null && t.assignee?.id === ctx.employeeId;
  const manages =
    ctx.isManager && ctx.employeeId !== null && t.assignee?.managerId === ctx.employeeId;
  const privileged = isPrivileged(ctx);
  const isApprover = ctx.employeeId !== null && t.approver?.id === ctx.employeeId;

  const canEdit = isCreator || manages || privileged;
  return {
    canView: isCreator || isAssignee || manages || privileged || isApprover,
    canDecide: isApprover && t.approvalStatus === 'PENDING',
    canEdit,
    canChangeStatus: canEdit || isAssignee,
    canDelete: isCreator || privileged,
  };
}

function serialize(t: TaskRow, ctx: Ctx) {
  const f = flags(t, ctx);
  return {
    id: t.id,
    title: t.title,
    description: t.description,
    status: t.status,
    priority: t.priority,
    dueDate: t.dueDate ? t.dueDate.toISOString().slice(0, 10) : null,
    completedAt: t.completedAt ? t.completedAt.toISOString() : null,
    createdAt: t.createdAt.toISOString(),
    creator: { name: t.creator.employees[0]?.fullName ?? t.creator.email },
    assignee: t.assignee
      ? { id: t.assignee.id, fullName: t.assignee.fullName, employeeCode: t.assignee.employeeCode }
      : null,
    approver: t.approver ? { id: t.approver.id, fullName: t.approver.fullName, employeeCode: t.approver.employeeCode } : null,
    approvalStatus: t.approvalStatus,
    approvalNote: t.approvalNote,
    approvalAt: t.approvalAt ? t.approvalAt.toISOString() : null,
    permissions: { canEdit: f.canEdit, canChangeStatus: f.canChangeStatus, canDelete: f.canDelete, canDecide: f.canDecide },
  };
}

// Kiểm tra người gọi có được giao việc cho nhân viên này không
async function checkAssignable(ctx: Ctx, assigneeId: string): Promise<string | null> {
  const target = await prisma.employee.findUnique({
    where: { id: assigneeId, orgId: ctx.orgId },
    select: { id: true, status: true, managerId: true },
  });
  if (!target) return MSG.assigneeNotFound;
  if (target.status !== 'ACTIVE') return MSG.assigneeInactive;

  if (isPrivileged(ctx)) return null; // HR, ADMIN: giao cho bất kỳ ai
  if (ctx.employeeId === target.id) return null; // tự giao cho mình
  if (ctx.isManager && ctx.employeeId !== null && target.managerId === ctx.employeeId) {
    return null; // quản lý giao cho cấp dưới trực tiếp
  }
  return MSG.cannotAssign;
}

// Kiểm tra người được chọn làm người phê duyệt
async function checkApprover(ctx: Ctx, approverId: string): Promise<string | null> {
  if (ctx.employeeId === approverId) return MSG.approverSelf;
  const target = await prisma.employee.findFirst({
    where: { id: approverId, orgId: ctx.orgId, status: 'ACTIVE' },
    select: { id: true },
  });
  if (!target) return MSG.approverNotFound;
  const allowed = await approverCandidates(ctx);
  return allowed.some((e) => e.id === approverId) ? null : MSG.approverInvalid;
}

// Người có thể chọn làm người phê duyệt: cấp trên trực tiếp và các cấp trên nữa (HR, quản trị chọn được mọi người)
async function approverCandidates(ctx: Ctx) {
  const select = { id: true, fullName: true, employeeCode: true, managerId: true } as const;
  if (isPrivileged(ctx)) {
    const rows = await prisma.employee.findMany({
      where: { orgId: ctx.orgId, status: 'ACTIVE', ...(ctx.employeeId ? { id: { not: ctx.employeeId } } : {}) },
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
      take: 300,
      select,
    });
    return rows;
  }
  const chain: { id: string; fullName: string; employeeCode: string; managerId: string | null }[] = [];
  let next: string | null = ctx.employeeId
    ? ((await prisma.employee.findUnique({ where: { id: ctx.employeeId }, select: { managerId: true } }))?.managerId ?? null)
    : null;
  for (let i = 0; i < 6 && next; i += 1) {
    const e = await prisma.employee.findFirst({ where: { id: next, orgId: ctx.orgId, status: 'ACTIVE' }, select });
    if (!e || chain.some((c) => c.id === e.id)) break;
    chain.push(e);
    next = e.managerId;
  }
  return chain;
}

// Tạo thông báo cho các tài khoản (bỏ chính người vừa thao tác). Lỗi ở đây không làm hỏng thao tác chính.
async function notify(
  request: FastifyRequest,
  recipients: (string | null | undefined)[],
  title: string,
  taskId: string,
) {
  try {
    const targets = [
      ...new Set(
        recipients.filter((id): id is string => typeof id === 'string' && id !== request.user.sub),
      ),
    ];
    if (targets.length === 0) return;
    await prisma.notification.createMany({
      data: targets.map((userId) => ({ userId, orgId: orgOf(request).orgId, type: 'TASK', title, taskId })),
    });
  } catch (err) {
    request.log.error({ err }, 'Khong tao duoc thong bao');
  }
}

function loadTask(id: string, orgId: string) {
  return prisma.task.findFirst({ where: { id, orgId }, select: taskSelect });
}

export async function taskRoutes(app: FastifyInstance) {
  const auth = { preHandler: [authenticate, requireOrg()] };

  // ===== Danh sách người có thể được giao việc (theo quyền của người gọi) =====
  app.get('/tasks/assignees', auth, async (request) => {
    const ctx = await getCtx(request);

    let where: Prisma.EmployeeWhereInput;
    if (isPrivileged(ctx)) {
      where = { orgId: ctx.orgId, status: 'ACTIVE' };
    } else if (ctx.employeeId === null) {
      return { assignees: [] };
    } else if (ctx.isManager) {
      where = { orgId: ctx.orgId, status: 'ACTIVE', OR: [{ id: ctx.employeeId }, { managerId: ctx.employeeId }] };
    } else {
      where = { orgId: ctx.orgId, status: 'ACTIVE', id: ctx.employeeId };
    }

    const rows = await prisma.employee.findMany({
      where,
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
      take: 300,
      select: { id: true, fullName: true, employeeCode: true },
    });
    return { assignees: rows };
  });

  // ===== Danh sách người có thể chọn làm người phê duyệt =====
  app.get('/tasks/approvers', auth, async (request) => {
    const ctx = await getCtx(request);
    const rows = await approverCandidates(ctx);
    return { approvers: rows.map((e) => ({ id: e.id, fullName: e.fullName, employeeCode: e.employeeCode })) };
  });

  // ===== Danh sách công việc: MINE (của tôi), TEAM (nhóm của tôi), ALL (HR, ADMIN) =====
  app.get('/tasks', auth, async (request, reply) => {
    const parsed = listQuery.safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send(formatIssues(parsed.error));
    }
    const { view, status } = parsed.data;
    const ctx = await getCtx(request);

    let base: Prisma.TaskWhereInput;
    if (view === 'ALL') {
      if (!isPrivileged(ctx)) return reply.code(403).send({ message: MSG.noView });
      base = {};
    } else if (view === 'TEAM') {
      if (!ctx.isManager || ctx.employeeId === null) {
        return reply.code(403).send({ message: MSG.noView });
      }
      base = { assignee: { managerId: ctx.employeeId } };
    } else if (view === 'APPROVAL') {
      if (ctx.employeeId === null) return reply.code(403).send({ message: MSG.noView });
      base = { approverId: ctx.employeeId };
    } else {
      base = {
        OR: [
          { creatorUserId: ctx.userId },
          ...(ctx.employeeId ? [{ assigneeId: ctx.employeeId }] : []),
        ],
      };
    }
    const where: Prisma.TaskWhereInput = { ...base, orgId: ctx.orgId, ...(status ? { status } : {}) };

    const orderBy: Prisma.TaskOrderByWithRelationInput[] = [
      { dueDate: { sort: 'asc', nulls: 'last' } },
      { createdAt: 'desc' },
    ];

    const rows = await prisma.task.findMany({ where, orderBy, take: 200, select: taskSelect });
    return { tasks: rows.map((t) => serialize(t, ctx)) };
  });

  // ===== Chi tiết một công việc kèm bình luận =====
  app.get('/tasks/:id', auth, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }
    const ctx = await getCtx(request);

    const task = await loadTask(params.data.id, ctx.orgId);
    // Không xem được thì cũng báo "không tìm thấy" để không lộ công việc có tồn tại
    if (!task || !flags(task, ctx).canView) {
      return reply.code(404).send({ message: MSG.notFound });
    }

    const comments = await prisma.taskComment.findMany({
      where: { taskId: task.id },
      orderBy: { createdAt: 'asc' },
      take: 200,
      select: commentSelect,
    });

    const attachments = await prisma.taskAttachment.findMany({
      where: { taskId: task.id },
      orderBy: { createdAt: 'asc' },
      take: 50,
    });

    return {
      task: serialize(task, ctx),
      attachments: attachments.map((a) => ({
        id: a.id,
        name: a.fileName,
        type: a.fileType,
        size: a.fileSize,
        createdAt: a.createdAt.toISOString(),
        canDelete: a.uploaderUserId === ctx.userId || flags(task, ctx).canEdit,
      })),
      comments: comments.map((c) => ({
        id: c.id,
        content: c.content,
        createdAt: c.createdAt.toISOString(),
        author: c.author.employees[0]?.fullName ?? c.author.email,
      })),
    };
  });

  // ===== Tạo công việc =====
  app.post('/tasks', auth, async (request, reply) => {
    const parsed = createSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send(formatIssues(parsed.error));
    }
    const { title, description, priority, dueDate, assigneeId, approverId } = parsed.data;
    const ctx = await getCtx(request);

    // Nhân viên và quản lý cần có hồ sơ; HR và ADMIN có thể chưa có
    if (!isPrivileged(ctx) && ctx.employeeId === null) {
      return reply.code(403).send({ message: MSG.noProfile });
    }
    if (dueDate && toDateOnlyUtc(dueDate).getTime() < toDateOnlyUtc(companyDateString()).getTime()) {
      return reply.code(400).send({ message: MSG.pastDue });
    }
    if (assigneeId) {
      const error = await checkAssignable(ctx, assigneeId);
      if (error) {
        return reply.code(error === MSG.assigneeNotFound ? 400 : 403).send({ message: error });
      }
    }

    if (approverId) {
      const error = await checkApprover(ctx, approverId);
      if (error) return reply.code(error === MSG.approverNotFound ? 400 : 403).send({ message: error });
    }

    const created = await prisma.task.create({
      data: {
        approverId: approverId ?? null,
        approvalStatus: approverId ? 'PENDING' : 'NONE',
        title,
        description: description && description.length > 0 ? description : null,
        priority: priority ?? 'MEDIUM',
        dueDate: dueDate ? toDateOnlyUtc(dueDate) : null,
        creatorUserId: ctx.userId,
        orgId: ctx.orgId,
        assigneeId: assigneeId ?? null,
      },
      select: taskSelect,
    });

    await notify(request, [created.assignee?.userId], `Bạn được giao công việc "${title}"`, created.id);
    if (created.approver) {
      await notify(request, [created.approver.userId], `Bạn có công việc cần phê duyệt: "${title}"`, created.id);
    }
    await recordAudit(request, {
      action: 'TASK_CREATED',
      entityType: 'Task',
      entityId: created.id,
      summary: `Tạo công việc "${title}"`,
    });

    return reply.code(201).send({ task: serialize(created, ctx) });
  });

  // ===== Sửa công việc =====
  app.patch('/tasks/:id', auth, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }
    const parsed = updateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send(formatIssues(parsed.error));
    }
    const d = parsed.data;
    const ctx = await getCtx(request);

    const existing = await loadTask(params.data.id, ctx.orgId);
    if (!existing) {
      return reply.code(404).send({ message: MSG.notFound });
    }
    const f = flags(existing, ctx);
    if (!f.canView) return reply.code(404).send({ message: MSG.notFound });
    if (!f.canEdit) return reply.code(403).send({ message: MSG.noEdit });

    // Chỉ kiểm tra hạn chót khi người dùng đổi nó
    const currentDue = existing.dueDate ? existing.dueDate.toISOString().slice(0, 10) : null;
    if (
      d.dueDate &&
      d.dueDate !== currentDue &&
      toDateOnlyUtc(d.dueDate).getTime() < toDateOnlyUtc(companyDateString()).getTime()
    ) {
      return reply.code(400).send({ message: MSG.pastDue });
    }

    // Chỉ kiểm tra quyền giao việc khi người nhận thật sự thay đổi
    const assigneeChanged = d.assigneeId !== undefined && d.assigneeId !== (existing.assignee?.id ?? null);
    if (assigneeChanged && d.assigneeId) {
      const error = await checkAssignable(ctx, d.assigneeId);
      if (error) {
        return reply.code(error === MSG.assigneeNotFound ? 400 : 403).send({ message: error });
      }
    }

    const approverChanged = d.approverId !== undefined && d.approverId !== (existing.approver?.id ?? null);
    if (approverChanged && d.approverId) {
      const error = await checkApprover(ctx, d.approverId);
      if (error) return reply.code(error === MSG.approverNotFound ? 400 : 403).send({ message: error });
    }

    const data: Prisma.TaskUncheckedUpdateInput = {
      ...(approverChanged
        ? {
            approverId: d.approverId ?? null,
            approvalStatus: d.approverId ? 'PENDING' : 'NONE',
            approvalNote: null,
            approvalAt: null,
          }
        : {}),
      title: d.title,
      description: d.description === undefined ? undefined : d.description && d.description.length > 0 ? d.description : null,
      priority: d.priority,
      dueDate: d.dueDate === undefined ? undefined : d.dueDate === null ? null : toDateOnlyUtc(d.dueDate),
      assigneeId: d.assigneeId,
    };

    const updated = await prisma.task.update({
      where: { id: existing.id },
      data,
      select: taskSelect,
    });

    if (assigneeChanged && updated.assignee) {
      await notify(
        request,
        [updated.assignee.userId],
        `Bạn được giao công việc "${updated.title}"`,
        updated.id,
      );
    }
    if (approverChanged && updated.approver) {
      await notify(request, [updated.approver.userId], `Bạn có công việc cần phê duyệt: "${updated.title}"`, updated.id);
    }
    await recordAudit(request, {
      action: 'TASK_UPDATED',
      entityType: 'Task',
      entityId: updated.id,
      summary: `Sửa công việc "${updated.title}"`,
    });

    return { task: serialize(updated, ctx) };
  });

  // ===== Đổi trạng thái (người được giao cũng làm được) =====
  app.post('/tasks/:id/status', auth, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }
    const parsed = statusSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send(formatIssues(parsed.error));
    }
    const { status } = parsed.data;
    const ctx = await getCtx(request);

    const existing = await loadTask(params.data.id, ctx.orgId);
    if (!existing) {
      return reply.code(404).send({ message: MSG.notFound });
    }
    const f = flags(existing, ctx);
    if (!f.canView) return reply.code(404).send({ message: MSG.notFound });
    if (!f.canChangeStatus) return reply.code(403).send({ message: MSG.noStatus });

    if (status === existing.status) {
      return { task: serialize(existing, ctx) }; // không đổi gì
    }
    // Công việc cần phê duyệt thì chỉ được làm sau khi người phê duyệt đồng ý
    if (existing.approvalStatus === 'PENDING' && status !== 'TODO') {
      return reply.code(409).send({ message: MSG.waitingApproval });
    }
    if (existing.approvalStatus === 'REJECTED' && status !== 'TODO') {
      return reply.code(409).send({ message: MSG.rejectedApproval });
    }

    const updated = await prisma.task.update({
      where: { id: existing.id },
      data: { status, completedAt: status === 'DONE' ? new Date() : null },
      select: taskSelect,
    });

    await notify(
      request,
      [existing.creatorUserId, existing.assignee?.userId],
      `Công việc "${existing.title}" chuyển sang "${STATUS_TEXT[status]}"`,
      existing.id,
    );
    await recordAudit(request, {
      action: 'TASK_STATUS_CHANGED',
      entityType: 'Task',
      entityId: existing.id,
      summary: `Công việc "${existing.title}" → ${STATUS_TEXT[status]}`,
    });

    return { task: serialize(updated, ctx) };
  });

  // ===== Người phê duyệt đồng ý hoặc từ chối =====
  app.post('/tasks/:id/approval', auth, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID khong hop le' });
    const parsed = decisionSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send(formatIssues(parsed.error));
    const ctx = await getCtx(request);

    const existing = await loadTask(params.data.id, ctx.orgId);
    if (!existing || !flags(existing, ctx).canView) return reply.code(404).send({ message: MSG.notFound });
    if (!flags(existing, ctx).canDecide) return reply.code(403).send({ message: MSG.noDecide });

    const { decision, note } = parsed.data;
    const updated = await prisma.task.update({
      where: { id: existing.id },
      data: {
        approvalStatus: decision,
        approvalNote: note && note.length > 0 ? note : null,
        approvalAt: new Date(),
      },
      select: taskSelect,
    });

    const verb = decision === 'APPROVED' ? 'đã đồng ý' : 'đã từ chối';
    await notify(
      request,
      [existing.creatorUserId, existing.assignee?.userId],
      `Công việc "${existing.title}" ${verb} phê duyệt`,
      existing.id,
    );
    await recordAudit(request, {
      action: decision === 'APPROVED' ? 'TASK_APPROVED' : 'TASK_REJECTED',
      entityType: 'Task',
      entityId: existing.id,
      summary: `Công việc "${existing.title}" ${verb} phê duyệt`,
    });

    return { task: serialize(updated, ctx) };
  });

  // ===== Xóa công việc =====
  app.delete('/tasks/:id', auth, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }
    const ctx = await getCtx(request);

    const existing = await loadTask(params.data.id, ctx.orgId);
    if (!existing) {
      return reply.code(404).send({ message: MSG.notFound });
    }
    const f = flags(existing, ctx);
    if (!f.canView) return reply.code(404).send({ message: MSG.notFound });
    if (!f.canDelete) return reply.code(403).send({ message: MSG.noDelete });

    const files = await prisma.taskAttachment.findMany({ where: { taskId: existing.id }, select: { filePath: true } });
    await prisma.task.delete({ where: { id: existing.id } }); // bình luận và tệp đính kèm bị xóa theo (onDelete: Cascade)
    for (const f of files) await rm(path.join(TASK_DIR, path.basename(f.filePath)), { force: true }).catch(() => undefined);

    await recordAudit(request, {
      action: 'TASK_DELETED',
      entityType: 'Task',
      entityId: existing.id,
      summary: `Xóa công việc "${existing.title}"`,
    });

    return reply.code(204).send();
  });

  // ===== Tệp đính kèm (PDF, Word, Excel, PowerPoint, ảnh) =====
  app.post(
    '/tasks/:id/files',
    { ...auth, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = idParams.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ message: 'ID khong hop le' });
      const ctx = await getCtx(request);
      const existing = await loadTask(params.data.id, ctx.orgId);
      if (!existing || !flags(existing, ctx).canView) return reply.code(404).send({ message: MSG.notFound });
      if ((await prisma.taskAttachment.count({ where: { taskId: existing.id } })) >= MAX_ATTACHMENTS) {
        return reply.code(409).send({ message: 'Moi cong viec dinh kem toi da 10 tep' });
      }

      let data;
      try {
        data = await request.file();
      } catch {
        return reply.code(400).send({ message: 'Du lieu tai len khong hop le' });
      }
      if (!data) return reply.code(400).send({ message: 'Thieu tep dinh kem' });
      let buffer: Buffer;
      try {
        buffer = await data.toBuffer();
      } catch {
        return reply.code(413).send({ message: 'Tep qua lon (toi da 25MB)' });
      }
      if (data.file.truncated) return reply.code(413).send({ message: 'Tep qua lon (toi da 25MB)' });

      if (!(await hasRoomFor(ctx.orgId, buffer.length))) {
        return reply.code(413).send({ message: STORAGE_FULL_MESSAGE, code: 'STORAGE_FULL' });
      }
      const saved = await storeFile(buffer, data.filename, TASK_DIR);
      if (!saved) {
        return reply.code(400).send({ message: 'Chi gui duoc anh, video, PDF hoac tai lieu Word, Excel, PowerPoint' });
      }
      const row = await prisma.taskAttachment.create({
        data: {
          taskId: existing.id,
          uploaderUserId: ctx.userId,
          fileName: saved.name,
          fileType: saved.mime,
          fileSize: saved.size,
          filePath: saved.stored,
        },
      });
      await notify(
        request,
        [existing.approver?.userId, existing.assignee?.userId, existing.creatorUserId],
        `Có tài liệu mới ở công việc "${existing.title}"`,
        existing.id,
      );
      return reply.code(201).send({
        attachment: { id: row.id, name: row.fileName, type: row.fileType, size: row.fileSize, createdAt: row.createdAt.toISOString(), canDelete: true },
      });
    },
  );

  async function loadAttachment(request: FastifyRequest, fileId: string) {
    const ctx = await getCtx(request);
    const a = await prisma.taskAttachment.findFirst({ where: { id: fileId, task: { orgId: ctx.orgId } } });
    if (!a) return null;
    const task = await loadTask(a.taskId, ctx.orgId);
    if (!task || !flags(task, ctx).canView) return null;
    return { a, ctx, canEdit: flags(task, ctx).canEdit };
  }

  app.get('/tasks/files/:fileId', auth, async (request, reply) => {
    const params = fileParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID khong hop le' });
    const found = await loadAttachment(request, params.data.fileId);
    if (!found) return reply.code(404).send({ message: 'Khong tim thay tep' });
    const full = path.join(TASK_DIR, path.basename(found.a.filePath));
    try {
      await stat(full);
    } catch {
      return reply.code(404).send({ message: 'Khong tim thay tep' });
    }
    const inline = found.a.fileType.startsWith('image/') || found.a.fileType === 'application/pdf';
    reply.header('Content-Type', found.a.fileType);
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(found.a.fileName)}`);
    return reply.send(createReadStream(full));
  });

  app.delete('/tasks/files/:fileId', auth, async (request, reply) => {
    const params = fileParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID khong hop le' });
    const found = await loadAttachment(request, params.data.fileId);
    if (!found) return reply.code(404).send({ message: 'Khong tim thay tep' });
    if (found.a.uploaderUserId !== found.ctx.userId && !found.canEdit) {
      return reply.code(403).send({ message: 'Ban khong co quyen xoa tep nay' });
    }
    await prisma.taskAttachment.delete({ where: { id: found.a.id } });
    await rm(path.join(TASK_DIR, path.basename(found.a.filePath)), { force: true }).catch(() => undefined);
    return reply.code(204).send();
  });

  // ===== Thêm bình luận =====
  app.post('/tasks/:id/comments', auth, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }
    const parsed = commentSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send(formatIssues(parsed.error));
    }
    const ctx = await getCtx(request);

    const existing = await loadTask(params.data.id, ctx.orgId);
    if (!existing || !flags(existing, ctx).canView) {
      return reply.code(404).send({ message: MSG.notFound });
    }

    const comment = await prisma.taskComment.create({
      data: { taskId: existing.id, authorUserId: ctx.userId, content: parsed.data.content },
      select: commentSelect,
    });

    await notify(
      request,
      [existing.creatorUserId, existing.assignee?.userId],
      `Bình luận mới ở công việc "${existing.title}"`,
      existing.id,
    );

    return reply.code(201).send({
      comment: {
        id: comment.id,
        content: comment.content,
        createdAt: comment.createdAt.toISOString(),
        author: comment.author.employees[0]?.fullName ?? comment.author.email,
      },
    });
  });
}