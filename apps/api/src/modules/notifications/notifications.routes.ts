import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { authenticate } from '../../middlewares/auth.js';
import { orgOf, requireOrg } from '../orgs/access.js';

const idParams = z.object({ id: z.string().uuid() });

export async function notificationRoutes(app: FastifyInstance) {
  // Thông báo của chính tôi: 30 cái mới nhất và số chưa đọc
  app.get('/notifications', { preHandler: [authenticate, requireOrg()] }, async (request) => {
    const userId = request.user.sub;

    const [unreadCount, rows] = await Promise.all([
      prisma.notification.count({ where: { userId, orgId: orgOf(request).orgId, readAt: null } }),
      prisma.notification.findMany({
        where: { userId, orgId: orgOf(request).orgId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 30,
        select: { id: true, type: true, title: true, taskId: true, readAt: true, createdAt: true },
      }),
    ]);

    return {
      unreadCount,
      items: rows.map((n) => ({
        id: n.id,
        type: n.type,
        title: n.title,
        taskId: n.taskId,
        read: n.readAt !== null,
        createdAt: n.createdAt.toISOString(),
      })),
    };
  });

  // Đánh dấu tất cả đã đọc
  app.post('/notifications/read-all', { preHandler: [authenticate, requireOrg()] }, async (request, reply) => {
    await prisma.notification.updateMany({
      where: { userId: request.user.sub, readAt: null },
      data: { readAt: new Date() },
    });
    return reply.code(204).send();
  });

  // Đánh dấu một thông báo đã đọc (điều kiện userId bảo đảm chỉ đọc được thông báo của chính mình)
  app.post('/notifications/:id/read', { preHandler: [authenticate, requireOrg()] }, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }
    await prisma.notification.updateMany({
      where: { id: params.data.id, userId: request.user.sub, readAt: null },
      data: { readAt: new Date() },
    });
    return reply.code(204).send();
  });
}