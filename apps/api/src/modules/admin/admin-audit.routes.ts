import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import { z } from 'zod';
import type { Prisma } from '../../generated/prisma/client.js';
import { prisma } from '../../lib/prisma.js';
import { formatIssues } from '../../lib/validation.js';
import { authenticate } from '../../middlewares/auth.js';
import { requirePlatformAdmin } from './admin.routes.js';

const listQuery = z.object({
  action: z.string().trim().max(50).optional(),
  search: z.string().trim().max(100).optional(),
  orgId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export async function adminAuditRoutes(app: FastifyInstance) {
  // Chủ ứng dụng xem nhật ký của toàn hệ thống (mọi tổ chức)
  app.get(
    '/admin/audit-logs',
    { preHandler: [authenticate, requirePlatformAdmin] },
    async (request, reply) => {
      const parsed = listQuery.safeParse(request.query);
      if (!parsed.success) return reply.code(400).send(formatIssues(parsed.error));
      const { action, search, orgId, page, pageSize } = parsed.data;

      const where: Prisma.AuditLogWhereInput = {
        ...(orgId ? { orgId } : {}),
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
          include: { org: { select: { name: true } } },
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
          orgName: r.org?.name ?? null,
        })),
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      };
    },
  );
}
