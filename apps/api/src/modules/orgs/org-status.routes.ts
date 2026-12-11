import type { FastifyInstance } from 'fastify';
import { prisma } from '../../lib/prisma.js';
import { authenticate } from '../../middlewares/auth.js';

export async function orgStatusRoutes(app: FastifyInstance) {
  // Trạng thái (đang dùng / bị khóa) của các tổ chức mà người dùng là thành viên
  app.get('/orgs/mine/status', { preHandler: [authenticate] }, async (request) => {
    const memberships = await prisma.membership.findMany({
      where: { userId: request.user.sub },
      select: { orgId: true },
    });
    const orgs = await prisma.organization.findMany({
      where: { id: { in: memberships.map((m) => m.orgId) } },
      select: { id: true, status: true, suspendedReason: true },
    });
    return { orgs };
  });
}