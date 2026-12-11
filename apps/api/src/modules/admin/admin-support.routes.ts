import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { authenticate } from '../../middlewares/auth.js';
import { messageSelect, receiveSupportUpload, toMessageDto } from '../billing/support-files.js';
import { requirePlatformAdmin } from './admin.routes.js';

const orgParams = z.object({ orgId: z.string().uuid() });
const bodySchema = z.object({ body: z.string().trim().min(1).max(2000) });

export async function adminSupportRoutes(app: FastifyInstance) {
  const pre = [authenticate, requirePlatformAdmin];

  app.get('/admin/support/:orgId/messages', { preHandler: pre }, async (request, reply) => {
    const params = orgParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'Du lieu khong hop le' });
    const { orgId } = params.data;

    await prisma.supportMessage.updateMany({
      where: { orgId, fromPlatform: false, readAt: null },
      data: { readAt: new Date() },
    });
    const rows = await prisma.supportMessage.findMany({
      where: { orgId },
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: messageSelect,
    });
    return { messages: rows.reverse().map(toMessageDto) };
  });

  app.post('/admin/support/:orgId/messages', { preHandler: pre }, async (request, reply) => {
    const params = orgParams.safeParse(request.params);
    const body = bodySchema.safeParse(request.body);
    if (!params.success || !body.success) {
      return reply.code(400).send({ message: 'Du lieu khong hop le' });
    }
    const org = await prisma.organization.findUnique({
      where: { id: params.data.orgId },
      select: { id: true },
    });
    if (!org) return reply.code(404).send({ message: 'Khong tim thay to chuc' });
    await prisma.supportMessage.create({
      data: { orgId: org.id, senderId: request.user.sub, fromPlatform: true, body: body.data.body },
    });
    return reply.code(204).send();
  });

  app.post('/admin/support/:orgId/upload', { preHandler: pre }, async (request, reply) => {
    const params = orgParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'Du lieu khong hop le' });
    const org = await prisma.organization.findUnique({
      where: { id: params.data.orgId },
      select: { id: true },
    });
    if (!org) return reply.code(404).send({ message: 'Khong tim thay to chuc' });
    return receiveSupportUpload(request, reply, org.id, true);
  });
}