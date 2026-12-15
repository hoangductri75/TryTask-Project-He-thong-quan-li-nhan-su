import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import { z } from 'zod';
import type { Prisma } from '../../generated/prisma/client.js';
import { prisma } from '../../lib/prisma.js';
import { formatIssues } from '../../lib/validation.js';
import { authenticate } from '../../middlewares/auth.js';
import { orgOf, requireOrg } from '../orgs/access.js';
import { auditTokenValid } from './audit-pin.routes.js';

const listQuery = z.object({
  action: z.string().trim().max(50).optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export async function auditRoutes(app: FastifyInstance) {
  // Chỉ Chủ sở hữu tổ chức được xem, và chỉ thấy nhật ký của tổ chức mình. Cố ý KHÔNG có route sửa hoặc xóa.
  app.get(
    '/audit-logs',
    { preHandler: [authenticate, requireOrg()] },
    async (request, reply) => {
      // Nhật ký chứa thao tác của mọi người: chỉ Chủ sở hữu của chính tổ chức này được xem
      if (!orgOf(request).isOwner) {
        return reply.code(403).send({ message: 'Ban khong co quyen thuc hien thao tac nay' });
      }

      // Phải nhập mã PIN nhật ký (do chủ sở hữu đặt) mới xem được
      if (!auditTokenValid(request, orgOf(request).orgId)) {
        return reply.code(403).send({ message: 'Can nhap ma PIN de xem nhat ky', code: 'AUDIT_PIN_REQUIRED' });
      }

      const parsed = listQuery.safeParse(request.query);
      if (!parsed.success) {
        return reply.code(400).send(formatIssues(parsed.error));
      }
      const { action, search, page, pageSize } = parsed.data;

      const where: Prisma.AuditLogWhereInput = {
        orgId: orgOf(request).orgId,
        ...(action ? { action } : {}),
        ...(search ? { actorEmail: { contains: search, mode: 'insensitive' } } : {}),
      };

      const [total, rows] = await Promise.all([
        prisma.auditLog.count({ where }),
        prisma.auditLog.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
      ]);

      return {
        items: rows.map((r) => ({
          id: r.id,
          createdAt: r.createdAt.toISOString(),
          actorEmail: r.actorEmail,
          action: r.action,
          entityType: r.entityType,
          entityId: r.entityId,
          summary: r.summary,
          ip: r.ip,
        })),
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      };
    },
  );
}