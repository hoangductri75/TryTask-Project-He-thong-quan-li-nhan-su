import { createReadStream } from 'node:fs';
import { access } from 'node:fs/promises';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { authenticate } from '../../middlewares/auth.js';
import { loadAccess } from '../orgs/access.js';
import {
  messageSelect,
  receiveSupportUpload,
  supportFilePath,
  toMessageDto,
} from './support-files.js';

const orgParams = z.object({ orgId: z.string().uuid() });
const idParams = z.object({ id: z.string().uuid() });
const bodySchema = z.object({ body: z.string().trim().min(1).max(2000) });

// Chỉ chủ sở hữu chat với bên cung cấp. KHÔNG dùng requireOrg: tổ chức bị khóa vẫn phải chat được.
async function isOwner(userId: string, orgId: string) {
  const access = await loadAccess(userId, orgId);
  return !!access && (access.isOwner || access.permissions.has('org.manage'));
}

export async function supportRoutes(app: FastifyInstance) {
  app.get('/orgs/:orgId/support/messages', { preHandler: [authenticate] }, async (request, reply) => {
    const params = orgParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'Du lieu khong hop le' });
    const { orgId } = params.data;
    if (!(await isOwner(request.user.sub, orgId))) {
      return reply.code(403).send({ message: 'Chi chu so huu moi dung duoc ho tro' });
    }

    await prisma.supportMessage.updateMany({
      where: { orgId, fromPlatform: true, readAt: null },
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

  app.post(
    '/orgs/:orgId/support/messages',
    { preHandler: [authenticate], config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const params = orgParams.safeParse(request.params);
      const body = bodySchema.safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.code(400).send({ message: 'Du lieu khong hop le' });
      }
      const { orgId } = params.data;
      if (!(await isOwner(request.user.sub, orgId))) {
        return reply.code(403).send({ message: 'Chi chu so huu moi dung duoc ho tro' });
      }
      await prisma.supportMessage.create({
        data: { orgId, senderId: request.user.sub, fromPlatform: false, body: body.data.body },
      });
      return reply.code(204).send();
    },
  );

  // Gửi tin kèm ảnh/video
  app.post(
    '/orgs/:orgId/support/upload',
    { preHandler: [authenticate], config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const params = orgParams.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ message: 'Du lieu khong hop le' });
      const { orgId } = params.data;
      if (!(await isOwner(request.user.sub, orgId))) {
        return reply.code(403).send({ message: 'Chi chu so huu moi dung duoc ho tro' });
      }
      return receiveSupportUpload(request, reply, orgId, false);
    },
  );

  // Tải tệp đính kèm: chủ ứng dụng, hoặc chủ sở hữu của đúng tổ chức đó
  app.get('/support/files/:id', { preHandler: [authenticate] }, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'Du lieu khong hop le' });

    const msg = await prisma.supportMessage.findUnique({
      where: { id: params.data.id },
      select: { orgId: true, filePath: true, fileType: true },
    });
    if (!msg || !msg.filePath || !msg.fileType) {
      return reply.code(404).send({ message: 'Khong tim thay tep' });
    }

    const me = await prisma.user.findUnique({
      where: { id: request.user.sub },
      select: { isPlatformAdmin: true, isActive: true },
    });
    const allowed = (me?.isActive && me.isPlatformAdmin) || (await isOwner(request.user.sub, msg.orgId));
    if (!allowed) return reply.code(404).send({ message: 'Khong tim thay tep' });

    const full = supportFilePath(msg.filePath);
    try {
      await access(full);
    } catch {
      return reply.code(404).send({ message: 'Khong tim thay tep' });
    }

    reply
      .header('Content-Type', msg.fileType)
      .header('X-Content-Type-Options', 'nosniff')
      .header('Content-Security-Policy', "default-src 'none'; sandbox")
      .header('Cache-Control', 'private, max-age=3600');
    return reply.send(createReadStream(full));
  });
}