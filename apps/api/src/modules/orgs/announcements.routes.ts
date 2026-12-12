import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import { z } from 'zod';
import { recordAudit } from '../../lib/audit.js';
import { prisma } from '../../lib/prisma.js';
import { formatIssues } from '../../lib/validation.js';
import { authenticate } from '../../middlewares/auth.js';
import { requireOrgAccess } from './access.js';

const MAX_RECIPIENTS = 2000;

const orgParams = z.object({ orgId: z.string().uuid() });
const itemParams = z.object({ orgId: z.string().uuid(), id: z.string().uuid() });
const bodySchema = z.object({
  title: z.string().trim().min(2).max(150),
  body: z.string().trim().min(1).max(2000),
});

export async function announcementRoutes(app: FastifyInstance) {
  const auth = { preHandler: authenticate };

  // ===== Danh sách thông báo của tổ chức (mọi thành viên đều xem được) =====
  app.get('/orgs/:orgId/announcements', auth, async (request, reply) => {
    const params = orgParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }
    const access = await requireOrgAccess(request, reply, params.data.orgId);
    if (!access) return reply;

    const rows = await prisma.announcement.findMany({
      where: { orgId: access.orgId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: { id: true, authorId: true, authorName: true, title: true, body: true, createdAt: true },
    });

    return {
      announcements: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    };
  });

  // ===== Gửi thông báo cho cả tổ chức (cần quyền announcement.send) =====
  app.post(
    '/orgs/:orgId/announcements',
    { preHandler: authenticate, config: { rateLimit: { max: 10, timeWindow: '1 hour' } } },
    async (request, reply) => {
      const params = orgParams.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ message: 'ID khong hop le' });
      }
      const parsed = bodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send(formatIssues(parsed.error));
      }
      const orgId = params.data.orgId;

      const access = await requireOrgAccess(request, reply, orgId, 'announcement.send');
      if (!access) return reply;

      const [org, me, members] = await Promise.all([
        prisma.organization.findUnique({ where: { id: orgId }, select: { name: true } }),
        prisma.membership.findUnique({
          where: { orgId_userId: { orgId, userId: request.user.sub } },
          select: {
            displayName: true,
            user: { select: { email: true, employees: { select: { fullName: true }, take: 1 } } },
          },
        }),
        prisma.membership.findMany({ where: { orgId }, take: MAX_RECIPIENTS, select: { userId: true } }),
      ]);
      if (!org || !me) {
        return reply.code(404).send({ message: 'Khong tim thay to chuc' });
      }

      const authorName = me.displayName ?? me.user.employees[0]?.fullName ?? me.user.email;

      const announcement = await prisma.announcement.create({
        data: {
          orgId,
          authorId: request.user.sub,
          authorName,
          title: parsed.data.title,
          body: parsed.data.body,
        },
        select: { id: true },
      });

      // Mỗi thành viên (trừ người gửi) nhận một thông báo trên chuông
      const recipients = members.map((m) => m.userId).filter((id) => id !== request.user.sub);
      if (recipients.length > 0) {
        try {
          await prisma.notification.createMany({
            data: recipients.map((userId) => ({
              userId,
              type: 'ANNOUNCEMENT',
              title: `${org.name}: ${parsed.data.title}`,
            })),
          });
        } catch (err) {
          // Thông báo trên chuông lỗi cũng không làm mất thông báo đã đăng
          request.log.error({ err }, 'Khong tao duoc thong bao tren chuong');
        }
      }

      await recordAudit(request, {
        action: 'ANNOUNCEMENT_SENT',
        entityType: 'Announcement',
        entityId: announcement.id,
        summary: `Gửi thông báo toàn tổ chức: ${parsed.data.title}`,
      });

      return reply.code(201).send({ announcement, notified: recipients.length });
    },
  );

  // ===== Xóa thông báo: người gửi (còn quyền gửi) hoặc người có quyền quản lý tổ chức =====
  app.delete('/orgs/:orgId/announcements/:id', auth, async (request, reply) => {
    const params = itemParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }
    const access = await requireOrgAccess(request, reply, params.data.orgId);
    if (!access) return reply;

    const item = await prisma.announcement.findFirst({
      where: { id: params.data.id, orgId: access.orgId },
      select: { id: true, authorId: true, title: true },
    });
    if (!item) {
      return reply.code(404).send({ message: 'Khong tim thay' });
    }

    const isAuthor = item.authorId === request.user.sub && access.permissions.has('announcement.send');
    if (!isAuthor && !access.permissions.has('org.manage')) {
      return reply.code(403).send({ message: 'Ban khong co quyen thuc hien thao tac nay' });
    }

    await prisma.announcement.delete({ where: { id: item.id } });

    await recordAudit(request, {
      action: 'ANNOUNCEMENT_DELETED',
      entityType: 'Announcement',
      entityId: item.id,
      summary: `Xóa thông báo: ${item.title}`,
    });

    return reply.code(204).send();
  });
}