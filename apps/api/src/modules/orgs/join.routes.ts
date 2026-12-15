import { randomInt } from 'node:crypto';
import type { FastifyInstance, FastifyReply } from 'fastify';
import '@fastify/jwt';
import { z } from 'zod';
import { recordAudit } from '../../lib/audit.js';
import { prisma } from '../../lib/prisma.js';
import { formatIssues } from '../../lib/validation.js';
import { authenticate } from '../../middlewares/auth.js';
import { covers, requireOrgAccess } from './access.js';

// Xin tham gia / mời tham gia tổ chức.
//  - Tổ chức có "mã mời" (hiện thành QR): người dùng quét hoặc nhập mã rồi xin vào, chờ người có quyền duyệt.
//  - Chiều ngược lại: người có quyền mời một địa chỉ email, người đó đăng nhập và chấp nhận.
// Người duyệt: chủ sở hữu hoặc vai trò có quyền "employees.manage" / "members.manage".

const APPROVER_PERMS = ['employees.manage', 'members.manage'] as const;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // bỏ ký tự dễ nhầm: I, O, 0, 1
const EMPLOYEE_ROLE_NAME = 'Nhân viên';

const orgParams = z.object({ orgId: z.string().uuid() });
const orgItemParams = z.object({ orgId: z.string().uuid(), id: z.string().uuid() });
const idParams = z.object({ id: z.string().uuid() });
const lookupQuery = z.object({ code: z.string().trim().min(4).max(20) });
const requestBody = z.object({
  code: z.string().trim().min(4).max(20),
  fullName: z.string().trim().min(2).max(100),
  message: z.string().trim().max(300).optional(),
});
const approveBody = z.object({ roleId: z.string().uuid().optional() });
const inviteBody = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  roleId: z.string().uuid().optional(),
});

class JoinError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function genCode(): string {
  let s = '';
  for (let i = 0; i < 10; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return s;
}

function normCode(code: string): string {
  return code.replace(/[\s-]/g, '').toUpperCase();
}

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' && err !== null && 'code' in err && (err as { code?: unknown }).code === 'P2002'
  );
}

// Những người được phép duyệt trong một tổ chức (để gửi thông báo khi có yêu cầu mới)
async function approverIds(orgId: string): Promise<string[]> {
  const rows = await prisma.membership.findMany({
    where: {
      orgId,
      role: { OR: [{ isOwner: true }, { permissions: { hasSome: [...APPROVER_PERMS] } }] },
    },
    select: { userId: true },
  });
  return rows.map((r) => r.userId);
}

async function quotaError(orgId: string): Promise<string | null> {
  const org = await prisma.organization.findUnique({
    where: { id: orgId },
    select: { isDefault: true, maxEmployees: true },
  });
  if (!org || org.isDefault) return null;
  const active = await prisma.employee.count({ where: { orgId, status: { not: 'RESIGNED' } } });
  if (active >= org.maxEmployees) {
    return `Tổ chức đã đạt giới hạn ${org.maxEmployees} nhân viên của gói. Cần nâng cấp gói để nhận thêm người.`;
  }
  return null;
}

// Vai trò mặc định cho người mới: "Nhân viên"
async function defaultRoleId(orgId: string): Promise<string | null> {
  const role = await prisma.orgRole.findUnique({
    where: { orgId_name: { orgId, name: EMPLOYEE_ROLE_NAME } },
    select: { id: true },
  });
  return role?.id ?? null;
}

// Đưa người dùng vào tổ chức: tạo thành viên + hồ sơ nhân viên (hoặc nối hồ sơ có sẵn cùng email),
// rồi đánh dấu yêu cầu đã duyệt, tất cả trong một giao dịch
async function admit(p: {
  requestId: string;
  orgId: string;
  userId: string;
  email: string;
  fullName: string | null;
  roleId: string;
  decidedById: string | null;
}): Promise<void> {
  const quota = await quotaError(p.orgId);
  if (quota) throw new JoinError(409, quota);

  await prisma.$transaction(async (tx) => {
    const member = await tx.membership.findUnique({
      where: { orgId_userId: { orgId: p.orgId, userId: p.userId } },
      select: { id: true },
    });
    if (!member) {
      await tx.membership.create({ data: { orgId: p.orgId, userId: p.userId, roleId: p.roleId } });
    }

    const existing = await tx.employee.findFirst({
      where: { orgId: p.orgId, OR: [{ userId: p.userId }, { email: { equals: p.email, mode: 'insensitive' } }] },
      select: { id: true, userId: true },
    });
    if (existing) {
      if (existing.userId && existing.userId !== p.userId) {
        throw new JoinError(409, 'Email này đã gắn với hồ sơ nhân viên của tài khoản khác trong tổ chức.');
      }
      if (!existing.userId) {
        await tx.employee.update({ where: { id: existing.id }, data: { userId: p.userId } });
      }
    } else {
      const codes = await tx.employee.findMany({ where: { orgId: p.orgId }, select: { employeeCode: true } });
      let max = 0;
      for (const c of codes) {
        const m = /^NV(\d+)$/.exec(c.employeeCode);
        if (m) max = Math.max(max, Number(m[1]));
      }
      await tx.employee.create({
        data: {
          orgId: p.orgId,
          employeeCode: `NV${String(max + 1).padStart(4, '0')}`,
          fullName: p.fullName?.trim() || p.email.split('@')[0],
          email: p.email,
          hireDate: new Date(),
          userId: p.userId,
        },
      });
    }

    await tx.joinRequest.update({
      where: { id: p.requestId },
      data: { status: 'APPROVED', decidedAt: new Date(), decidedById: p.decidedById, roleId: p.roleId, userId: p.userId },
    });
  });
}

function sendJoinError(reply: FastifyReply, err: unknown) {
  if (err instanceof JoinError) return reply.code(err.status).send({ message: err.message });
  if (isUniqueViolation(err)) {
    return reply.code(409).send({ message: 'Dữ liệu bị trùng (mã nhân viên hoặc email). Vui lòng thử lại.' });
  }
  throw err;
}

export async function joinRoutes(app: FastifyInstance) {
  const auth = { preHandler: authenticate };

  // ===================== Phía người dùng =====================

  // Xem tên tổ chức theo mã (để xác nhận trước khi gửi yêu cầu)
  app.get(
    '/join/lookup',
    { preHandler: authenticate, config: { rateLimit: { max: 30, timeWindow: '10 minutes' } } },
    async (request, reply) => {
      const q = lookupQuery.safeParse(request.query);
      if (!q.success) return reply.code(400).send(formatIssues(q.error));
      const org = await prisma.organization.findUnique({
        where: { joinCode: normCode(q.data.code) },
        select: { name: true, status: true },
      });
      if (!org || org.status === 'SUSPENDED') {
        return reply.code(404).send({ message: 'Mã không đúng hoặc đã bị tắt.' });
      }
      return { org: { name: org.name } };
    },
  );

  // Gửi yêu cầu tham gia
  app.post(
    '/join/requests',
    { preHandler: authenticate, config: { rateLimit: { max: 10, timeWindow: '1 hour' } } },
    async (request, reply) => {
      const parsed = requestBody.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send(formatIssues(parsed.error));
      const userId = request.user.sub;

      const org = await prisma.organization.findUnique({
        where: { joinCode: normCode(parsed.data.code) },
        select: { id: true, name: true, status: true },
      });
      if (!org || org.status === 'SUSPENDED') {
        return reply.code(404).send({ message: 'Mã không đúng hoặc đã bị tắt.' });
      }

      const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
      if (!user) return reply.code(401).send({ message: 'Phiên đăng nhập không hợp lệ' });

      const member = await prisma.membership.findUnique({
        where: { orgId_userId: { orgId: org.id, userId } },
        select: { id: true },
      });
      if (member) return reply.code(409).send({ message: 'Bạn đã là thành viên của tổ chức này.' });

      const pending = await prisma.joinRequest.findFirst({
        where: {
          orgId: org.id,
          status: 'PENDING',
          OR: [{ userId }, { email: { equals: user.email, mode: 'insensitive' } }],
        },
        select: { direction: true },
      });
      if (pending) {
        return reply.code(409).send({
          message:
            pending.direction === 'INVITE'
              ? 'Tổ chức này đã mời bạn. Hãy chấp nhận lời mời thay vì gửi yêu cầu.'
              : 'Bạn đã gửi yêu cầu cho tổ chức này, vui lòng chờ được duyệt.',
        });
      }

      const created = await prisma.joinRequest.create({
        data: {
          orgId: org.id,
          direction: 'REQUEST',
          userId,
          email: user.email,
          fullName: parsed.data.fullName,
          message: parsed.data.message || null,
          createdById: userId,
        },
        select: { id: true },
      });

      const ids = await approverIds(org.id);
      if (ids.length > 0) {
        await prisma.notification.createMany({
          data: ids.map((id) => ({
            userId: id,
            orgId: org.id,
            type: 'JOIN_REQUEST',
            title: `${parsed.data.fullName} (${user.email}) xin tham gia tổ chức`,
          })),
        });
      }

      await recordAudit(request, {
        action: 'JOIN_REQUESTED',
        orgId: org.id,
        entityType: 'JoinRequest',
        entityId: created.id,
        summary: `${user.email} xin tham gia tổ chức "${org.name}"`,
      });

      return reply.code(201).send({ id: created.id, orgName: org.name });
    },
  );

  // Yêu cầu của tôi và lời mời dành cho tôi
  app.get('/join/mine', auth, async (request, reply) => {
    const userId = request.user.sub;
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    if (!user) return reply.code(401).send({ message: 'Phiên đăng nhập không hợp lệ' });

    const [requests, invites] = await Promise.all([
      prisma.joinRequest.findMany({
        where: { userId, direction: 'REQUEST', status: { in: ['PENDING', 'REJECTED'] } },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: { id: true, status: true, createdAt: true, org: { select: { name: true } } },
      }),
      prisma.joinRequest.findMany({
        where: { direction: 'INVITE', status: 'PENDING', email: { equals: user.email, mode: 'insensitive' } },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: { id: true, createdAt: true, org: { select: { name: true } } },
      }),
    ]);

    return {
      requests: requests.map((r) => ({
        id: r.id,
        orgName: r.org.name,
        status: r.status,
        createdAt: r.createdAt.toISOString(),
      })),
      invites: invites.map((r) => ({ id: r.id, orgName: r.org.name, createdAt: r.createdAt.toISOString() })),
    };
  });

  // Hủy yêu cầu của chính mình
  app.post('/join/requests/:id/cancel', auth, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID không hợp lệ' });
    const res = await prisma.joinRequest.updateMany({
      where: { id: params.data.id, userId: request.user.sub, direction: 'REQUEST', status: 'PENDING' },
      data: { status: 'CANCELLED', decidedAt: new Date() },
    });
    if (res.count === 0) return reply.code(404).send({ message: 'Không tìm thấy yêu cầu' });
    return reply.code(204).send();
  });

  // Chấp nhận / từ chối lời mời
  async function loadMyInvite(userId: string, id: string) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    if (!user) return null;
    const invite = await prisma.joinRequest.findFirst({
      where: { id, direction: 'INVITE', status: 'PENDING', email: { equals: user.email, mode: 'insensitive' } },
      select: { id: true, orgId: true, roleId: true, org: { select: { name: true } } },
    });
    return invite ? { ...invite, email: user.email } : null;
  }

  app.post('/join/invites/:id/accept', auth, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID không hợp lệ' });
    const userId = request.user.sub;
    const invite = await loadMyInvite(userId, params.data.id);
    if (!invite) return reply.code(404).send({ message: 'Không tìm thấy lời mời (có thể đã bị thu hồi).' });

    let roleId = invite.roleId;
    if (roleId) {
      const ok = await prisma.orgRole.findFirst({ where: { id: roleId, orgId: invite.orgId, isOwner: false } });
      if (!ok) roleId = null;
    }
    roleId = roleId ?? (await defaultRoleId(invite.orgId));
    if (!roleId) return reply.code(409).send({ message: 'Tổ chức chưa có vai trò mặc định cho nhân viên.' });

    try {
      await admit({
        requestId: invite.id,
        orgId: invite.orgId,
        userId,
        email: invite.email,
        fullName: null,
        roleId,
        decidedById: userId,
      });
    } catch (err) {
      return sendJoinError(reply, err);
    }

    await recordAudit(request, {
      action: 'JOIN_INVITE_ACCEPTED',
      orgId: invite.orgId,
      entityType: 'JoinRequest',
      entityId: invite.id,
      summary: `${invite.email} chấp nhận lời mời vào tổ chức "${invite.org.name}"`,
    });
    return { orgId: invite.orgId };
  });

  app.post('/join/invites/:id/decline', auth, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID không hợp lệ' });
    const invite = await loadMyInvite(request.user.sub, params.data.id);
    if (!invite) return reply.code(404).send({ message: 'Không tìm thấy lời mời' });
    await prisma.joinRequest.update({
      where: { id: invite.id },
      data: { status: 'REJECTED', decidedAt: new Date(), decidedById: request.user.sub },
    });
    return reply.code(204).send();
  });

  // ===================== Phía tổ chức =====================

  // Mã mời hiện tại (tạo lần đầu khi chưa có)
  app.get('/orgs/:orgId/join-code', auth, async (request, reply) => {
    const params = orgParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID không hợp lệ' });
    const access = await requireOrgAccess(request, reply, params.data.orgId, ...APPROVER_PERMS);
    if (!access) return reply;
    const org = await prisma.organization.findUnique({ where: { id: access.orgId }, select: { joinCode: true } });
    return { code: org?.joinCode ?? null };
  });

  // Tạo mã mới (đổi mã cũ) — mã cũ lập tức vô hiệu
  app.post('/orgs/:orgId/join-code', auth, async (request, reply) => {
    const params = orgParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID không hợp lệ' });
    const access = await requireOrgAccess(request, reply, params.data.orgId, ...APPROVER_PERMS);
    if (!access) return reply;

    for (let i = 0; i < 5; i++) {
      try {
        const code = genCode();
        await prisma.organization.update({ where: { id: access.orgId }, data: { joinCode: code } });
        await recordAudit(request, {
          action: 'JOIN_CODE_RESET',
          orgId: access.orgId,
          entityType: 'Organization',
          entityId: access.orgId,
          summary: 'Tạo mã mời mới cho tổ chức',
        });
        return { code };
      } catch (err) {
        if (!isUniqueViolation(err)) throw err;
      }
    }
    return reply.code(500).send({ message: 'Không tạo được mã, vui lòng thử lại.' });
  });

  // Tắt mã mời
  app.delete('/orgs/:orgId/join-code', auth, async (request, reply) => {
    const params = orgParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID không hợp lệ' });
    const access = await requireOrgAccess(request, reply, params.data.orgId, ...APPROVER_PERMS);
    if (!access) return reply;
    await prisma.organization.update({ where: { id: access.orgId }, data: { joinCode: null } });
    await recordAudit(request, {
      action: 'JOIN_CODE_DISABLED',
      orgId: access.orgId,
      entityType: 'Organization',
      entityId: access.orgId,
      summary: 'Tắt mã mời của tổ chức',
    });
    return reply.code(204).send();
  });

  // Danh sách yêu cầu đang chờ và lời mời đã gửi
  app.get('/orgs/:orgId/join-requests', auth, async (request, reply) => {
    const params = orgParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID không hợp lệ' });
    const access = await requireOrgAccess(request, reply, params.data.orgId, ...APPROVER_PERMS);
    if (!access) return reply;

    const [rows, roles] = await Promise.all([
      prisma.joinRequest.findMany({
        where: { orgId: access.orgId, status: 'PENDING' },
        orderBy: { createdAt: 'asc' },
        take: 200,
        select: { id: true, direction: true, email: true, fullName: true, message: true, createdAt: true },
      }),
      prisma.orgRole.findMany({
        where: { orgId: access.orgId, isOwner: false },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, permissions: true },
      }),
    ]);

    const map = (r: (typeof rows)[number]) => ({
      id: r.id,
      email: r.email,
      fullName: r.fullName,
      message: r.message,
      createdAt: r.createdAt.toISOString(),
    });
    return {
      requests: rows.filter((r) => r.direction === 'REQUEST').map(map),
      invites: rows.filter((r) => r.direction === 'INVITE').map(map),
      // Chỉ cho gán vai trò không vượt quá quyền của người duyệt
      roles: roles.filter((r) => covers(access, r.permissions)).map((r) => ({ id: r.id, name: r.name })),
    };
  });

  // Duyệt yêu cầu
  app.post('/orgs/:orgId/join-requests/:id/approve', auth, async (request, reply) => {
    const params = orgItemParams.safeParse(request.params);
    const body = approveBody.safeParse(request.body ?? {});
    if (!params.success || !body.success) return reply.code(400).send({ message: 'Dữ liệu không hợp lệ' });
    const access = await requireOrgAccess(request, reply, params.data.orgId, ...APPROVER_PERMS);
    if (!access) return reply;

    const jr = await prisma.joinRequest.findFirst({
      where: { id: params.data.id, orgId: access.orgId, direction: 'REQUEST', status: 'PENDING' },
      select: { id: true, userId: true, email: true, fullName: true, org: { select: { name: true } } },
    });
    if (!jr || !jr.userId) return reply.code(404).send({ message: 'Không tìm thấy yêu cầu (có thể đã được xử lý).' });

    let roleId: string | null = null;
    if (body.data.roleId) {
      const role = await prisma.orgRole.findFirst({
        where: { id: body.data.roleId, orgId: access.orgId, isOwner: false },
        select: { id: true, permissions: true },
      });
      if (!role) return reply.code(400).send({ message: 'Vai trò không hợp lệ' });
      if (!covers(access, role.permissions)) {
        return reply.code(403).send({ message: 'Không thể cấp quyền vượt quá quyền của bạn' });
      }
      roleId = role.id;
    } else {
      roleId = await defaultRoleId(access.orgId);
    }
    if (!roleId) return reply.code(409).send({ message: 'Tổ chức chưa có vai trò "Nhân viên", hãy chọn một vai trò.' });

    try {
      await admit({
        requestId: jr.id,
        orgId: access.orgId,
        userId: jr.userId,
        email: jr.email,
        fullName: jr.fullName,
        roleId,
        decidedById: request.user.sub,
      });
    } catch (err) {
      return sendJoinError(reply, err);
    }

    await prisma.notification.create({
      data: {
        userId: jr.userId,
        orgId: access.orgId,
        type: 'JOIN_APPROVED',
        title: `Bạn đã được thêm vào tổ chức "${jr.org.name}"`,
      },
    });
    await recordAudit(request, {
      action: 'JOIN_APPROVED',
      orgId: access.orgId,
      entityType: 'JoinRequest',
      entityId: jr.id,
      summary: `Duyệt ${jr.email} tham gia tổ chức`,
    });
    return reply.code(204).send();
  });

  // Từ chối yêu cầu / thu hồi lời mời
  app.post('/orgs/:orgId/join-requests/:id/reject', auth, async (request, reply) => {
    const params = orgItemParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID không hợp lệ' });
    const access = await requireOrgAccess(request, reply, params.data.orgId, ...APPROVER_PERMS);
    if (!access) return reply;

    const jr = await prisma.joinRequest.findFirst({
      where: { id: params.data.id, orgId: access.orgId, status: 'PENDING' },
      select: { id: true, direction: true, email: true },
    });
    if (!jr) return reply.code(404).send({ message: 'Không tìm thấy yêu cầu (có thể đã được xử lý).' });

    await prisma.joinRequest.update({
      where: { id: jr.id },
      data: {
        status: jr.direction === 'INVITE' ? 'CANCELLED' : 'REJECTED',
        decidedAt: new Date(),
        decidedById: request.user.sub,
      },
    });
    await recordAudit(request, {
      action: jr.direction === 'INVITE' ? 'JOIN_INVITE_REVOKED' : 'JOIN_REJECTED',
      orgId: access.orgId,
      entityType: 'JoinRequest',
      entityId: jr.id,
      summary: jr.direction === 'INVITE' ? `Thu hồi lời mời ${jr.email}` : `Từ chối ${jr.email} tham gia tổ chức`,
    });
    return reply.code(204).send();
  });

  // Mời một email tham gia
  app.post('/orgs/:orgId/invites', auth, async (request, reply) => {
    const params = orgParams.safeParse(request.params);
    const body = inviteBody.safeParse(request.body);
    if (!params.success) return reply.code(400).send({ message: 'ID không hợp lệ' });
    if (!body.success) return reply.code(400).send(formatIssues(body.error));
    const access = await requireOrgAccess(request, reply, params.data.orgId, ...APPROVER_PERMS);
    if (!access) return reply;

    let roleId: string | null = null;
    if (body.data.roleId) {
      const role = await prisma.orgRole.findFirst({
        where: { id: body.data.roleId, orgId: access.orgId, isOwner: false },
        select: { id: true, permissions: true },
      });
      if (!role) return reply.code(400).send({ message: 'Vai trò không hợp lệ' });
      if (!covers(access, role.permissions)) {
        return reply.code(403).send({ message: 'Không thể cấp quyền vượt quá quyền của bạn' });
      }
      roleId = role.id;
    }

    const email = body.data.email;
    const target = await prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: { id: true },
    });
    if (target) {
      const member = await prisma.membership.findUnique({
        where: { orgId_userId: { orgId: access.orgId, userId: target.id } },
        select: { id: true },
      });
      if (member) return reply.code(409).send({ message: 'Người này đã là thành viên của tổ chức.' });
    }
    const dup = await prisma.joinRequest.findFirst({
      where: { orgId: access.orgId, status: 'PENDING', email: { equals: email, mode: 'insensitive' } },
      select: { id: true },
    });
    if (dup) return reply.code(409).send({ message: 'Email này đang có yêu cầu hoặc lời mời chờ xử lý.' });

    const created = await prisma.joinRequest.create({
      data: {
        orgId: access.orgId,
        direction: 'INVITE',
        userId: target?.id ?? null,
        email,
        roleId,
        createdById: request.user.sub,
      },
      select: { id: true },
    });
    await recordAudit(request, {
      action: 'JOIN_INVITE_SENT',
      orgId: access.orgId,
      entityType: 'JoinRequest',
      entityId: created.id,
      summary: `Mời ${email} tham gia tổ chức`,
    });
    return reply.code(201).send({ id: created.id });
  });
}
