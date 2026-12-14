import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { recordAudit } from '../../lib/audit.js';
import { prisma } from '../../lib/prisma.js';
import { authenticate } from '../../middlewares/auth.js';
import { accessUntilOf, subscriptionPlan } from '../billing/subscription.js';

// Chỉ tài khoản chủ ứng dụng (isPlatformAdmin) mới qua được
export async function requirePlatformAdmin(request: FastifyRequest, reply: FastifyReply) {
  const me = await prisma.user.findUnique({
    where: { id: request.user.sub },
    select: { isPlatformAdmin: true, isActive: true },
  });
  if (!me || !me.isActive || !me.isPlatformAdmin) {
    return reply.code(403).send({ message: 'Khong co quyen' });
  }
}

const idParams = z.object({ id: z.string().uuid() });
const suspendBody = z.object({ reason: z.string().trim().min(3).max(500) });

export async function adminRoutes(app: FastifyInstance) {
  const pre = [authenticate, requirePlatformAdmin];

  // Danh sách mọi tổ chức (không có dữ liệu nhân sự bên trong)
  app.get('/admin/orgs', { preHandler: pre }, async () => {
    const orgs = await prisma.organization.findMany({ orderBy: { createdAt: 'desc' } });

    const unreadRows = await prisma.supportMessage.groupBy({
      by: ['orgId'],
      where: { fromPlatform: false, readAt: null },
      _count: { _all: true },
    });
    const unread = new Map(unreadRows.map((r) => [r.orgId, r._count._all]));

    const memberships = await prisma.membership.findMany({
      select: { orgId: true, userId: true, roleId: true },
    });
    const ownerRoles = await prisma.orgRole.findMany({
      where: { isOwner: true },
      select: { id: true },
    });
    const ownerRoleIds = new Set(ownerRoles.map((r) => r.id));

    const ownerUserIds = memberships.filter((m) => ownerRoleIds.has(m.roleId)).map((m) => m.userId);
    const users = await prisma.user.findMany({
      where: { id: { in: ownerUserIds } },
      select: { id: true, email: true },
    });
    const emailOf = new Map(users.map((u) => [u.id, u.email]));

    return {
      orgs: orgs.map((o) => {
        const mine = memberships.filter((m) => m.orgId === o.id);
        const owner = mine.find((m) => ownerRoleIds.has(m.roleId));
        return {
          id: o.id,
          name: o.name,
          isDefault: o.isDefault,
          status: o.status,
          suspendedReason: o.suspendedReason,
          suspendedAt: o.suspendedAt,
          createdAt: o.createdAt,
          memberCount: mine.length,
          plan: subscriptionPlan(o),
          unreadSupport: unread.get(o.id) ?? 0,
          accessUntil: accessUntilOf(o),
          ownerEmail: owner ? (emailOf.get(owner.userId) ?? null) : null,
        };
      }),
    };
  });

  // Khóa tổ chức (kèm lý do)
  app.post('/admin/orgs/:id/suspend', { preHandler: pre }, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    const body = suspendBody.safeParse(request.body);
    if (!params.success || !body.success) {
      return reply.code(400).send({ message: 'Du lieu khong hop le' });
    }
    const org = await prisma.organization.findUnique({ where: { id: params.data.id } });
    if (!org) return reply.code(404).send({ message: 'Khong tim thay to chuc' });

    await prisma.organization.update({
      where: { id: org.id },
      data: { status: 'SUSPENDED', suspendedReason: body.data.reason, suspendedAt: new Date() },
    });
    await recordAudit(request, {
      action: 'ORG_SUSPENDED',
      orgId: org.id,
      actorUserId: request.user.sub,
      entityType: 'Organization',
      entityId: org.id,
      summary: `Khóa tổ chức ${org.name}: ${body.data.reason}`,
    });
    return reply.code(204).send();
  });

  // Mở khóa
  app.post('/admin/orgs/:id/unsuspend', { preHandler: pre }, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'Du lieu khong hop le' });
    const org = await prisma.organization.findUnique({ where: { id: params.data.id } });
    if (!org) return reply.code(404).send({ message: 'Khong tim thay to chuc' });

    await prisma.organization.update({
      where: { id: org.id },
      data: { status: 'ACTIVE', suspendedReason: null, suspendedAt: null },
    });
    await recordAudit(request, {
      action: 'ORG_UNSUSPENDED',
      orgId: org.id,
      actorUserId: request.user.sub,
      entityType: 'Organization',
      entityId: org.id,
      summary: `Mở khóa tổ chức ${org.name}`,
    });
    return reply.code(204).send();
  });
}