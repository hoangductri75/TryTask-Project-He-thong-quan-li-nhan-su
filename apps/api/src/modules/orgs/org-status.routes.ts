import type { FastifyInstance } from 'fastify';
import { prisma } from '../../lib/prisma.js';
import { authenticate } from '../../middlewares/auth.js';
import { accessUntilOf, blockInfo, subscriptionPlan } from '../billing/subscription.js';

export async function orgStatusRoutes(app: FastifyInstance) {
  // Trạng thái (dùng được / bị khóa / hết hạn) và số ngày còn lại của các tổ chức của tôi
  app.get('/orgs/mine/status', { preHandler: [authenticate] }, async (request) => {
    const memberships = await prisma.membership.findMany({
      where: { userId: request.user.sub },
      select: { orgId: true },
    });
    const orgs = await prisma.organization.findMany({
      where: { id: { in: memberships.map((m) => m.orgId) } },
    });
    return {
      orgs: orgs.map((o) => {
        const blocked = blockInfo(o);
        const until = accessUntilOf(o);
        return {
          id: o.id,
          status: blocked ? 'SUSPENDED' : 'ACTIVE',
          kind: blocked?.kind ?? null,
          suspendedReason: blocked?.suspendedReason ?? null,
          plan: subscriptionPlan(o),
          daysLeft: until ? Math.ceil((until.getTime() - Date.now()) / 86_400_000) : null,
        };
      }),
    };
  });
}