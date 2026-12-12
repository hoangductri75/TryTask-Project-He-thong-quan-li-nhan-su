import type { FastifyInstance, FastifyRequest } from 'fastify';
import '@fastify/jwt';
import { z } from 'zod';
import type { Prisma } from '../../generated/prisma/client.js';
import { companyDateString, toDateOnlyUtc } from '../../config/time.js';
import { recordAudit } from '../../lib/audit.js';
import { prisma } from '../../lib/prisma.js';
import { formatIssues } from '../../lib/validation.js';
import { authenticate } from '../../middlewares/auth.js';
import { orgOf, requireOrg } from '../orgs/access.js';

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
} as const;

const STATUS_TEXT = {
  TODO: 'Cần làm',
  IN_PROGRESS: 'Đang làm',
  REVIEW: 'Chờ duyệt',
  DONE: 'Hoàn thành',
} as const;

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
});

const createSchema = taskBody;
const updateSchema = taskBody.partial();
const statusSchema = z.object({ status: statusEnum });
const commentSchema = z.object({ content: z.string().trim().min(1).max(1000) });

const listQuery = z.object({
  view: z.enum(['MINE', 'TEAM', 'ALL']).default('MINE'),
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

  const canEdit = isCreator || manages || privileged;
  return {
    canView: isCreator || isAssignee || manages || privileged,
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
    permissions: { canEdit: f.canEdit, canChangeStatus: f.canChangeStatus, canDelete: f.canDelete },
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

    return {
      task: serialize(task, ctx),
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
    const { title, description, priority, dueDate, assigneeId } = parsed.data;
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

    const created = await prisma.task.create({
      data: {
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

    const data: Prisma.TaskUncheckedUpdateInput = {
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

    await prisma.task.delete({ where: { id: existing.id } }); // bình luận bị xóa theo (onDelete: Cascade)

    await recordAudit(request, {
      action: 'TASK_DELETED',
      entityType: 'Task',
      entityId: existing.id,
      summary: `Xóa công việc "${existing.title}"`,
    });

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