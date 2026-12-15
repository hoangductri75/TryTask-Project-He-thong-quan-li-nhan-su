import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import { z } from 'zod';
import { recordAudit } from '../../lib/audit.js';
import { prisma } from '../../lib/prisma.js';
import { formatIssues } from '../../lib/validation.js';
import { authenticate } from '../../middlewares/auth.js';
import { requirePlatformAdmin } from './admin.routes.js';
import { purgeOrganization } from './purge-org.js';

const params = z.object({ orgId: z.string().uuid() });
const body = z.object({ confirmName: z.string().trim().min(1).max(100) });

export async function adminDeleteRoutes(app: FastifyInstance) {
  // Xóa vĩnh viễn một tổ chức cùng toàn bộ dữ liệu của nó. Phải gõ lại đúng tên tổ chức để xác nhận.
  app.delete(
    '/admin/orgs/:orgId',
    { preHandler: [authenticate, requirePlatformAdmin] },
    async (request, reply) => {
      const p = params.safeParse(request.params);
      if (!p.success) return reply.code(400).send({ message: 'ID khong hop le' });
      const b = body.safeParse(request.body);
      if (!b.success) return reply.code(400).send(formatIssues(b.error));
      const orgId = p.data.orgId;

      const org = await prisma.organization.findUnique({
        where: { id: orgId },
        select: { id: true, name: true, isDefault: true },
      });
      if (!org) return reply.code(404).send({ message: 'Khong tim thay to chuc' });
      if (org.isDefault) {
        return reply.code(409).send({ message: 'Khong the xoa to chuc mac dinh' });
      }
      if (b.data.confirmName !== org.name) {
        return reply.code(400).send({ message: 'Ten xac nhan khong dung' });
      }

      await purgeOrganization(orgId, (m) => request.log.warn(m));

      await recordAudit(request, {
        action: 'ORG_DELETED',
        orgId: null,
        entityType: 'Organization',
        entityId: orgId,
        summary: `Xóa tổ chức "${org.name}"`,
      });

      return reply.code(204).send();
    },
  );
}