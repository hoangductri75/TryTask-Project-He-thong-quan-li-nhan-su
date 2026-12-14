import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import { z } from 'zod';
import { recordAudit } from '../../lib/audit.js';
import { prisma } from '../../lib/prisma.js';
import { decryptText } from '../../lib/secret-box.js';
import { authenticate } from '../../middlewares/auth.js';
import { orgOf, requireOrg } from '../orgs/access.js';

const idParams = z.object({ id: z.string().uuid() });

// Xem đầy đủ số CCCD. Chỉ: chính chủ, chủ sở hữu tổ chức, hoặc quản lý cấp trên (trực tiếp hay gián tiếp).
export async function nationalIdRoutes(app: FastifyInstance) {
  app.get('/employees/:id/national-id', { preHandler: [authenticate, requireOrg()] }, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID khong hop le' });
    const access = orgOf(request);
    const userId = request.user.sub;

    const target = await prisma.employee.findFirst({
      where: { id: params.data.id, orgId: access.orgId },
      select: { id: true, userId: true, managerId: true, nationalIdEnc: true },
    });
    if (!target) return reply.code(404).send({ message: 'Khong tim thay nhan vien' });

    const isSelf = target.userId === userId;
    let allowed = isSelf || access.isOwner;
    if (!allowed) {
      const me = await prisma.employee.findFirst({ where: { orgId: access.orgId, userId }, select: { id: true } });
      // Đi ngược chuỗi quản lý của người được xem; gặp mình nghĩa là mình ở cấp trên
      let cursor = target.managerId;
      for (let i = 0; me && cursor && i < 30; i += 1) {
        if (cursor === me.id) {
          allowed = true;
          break;
        }
        const up = await prisma.employee.findFirst({ where: { id: cursor, orgId: access.orgId }, select: { managerId: true } });
        cursor = up?.managerId ?? null;
      }
    }
    if (!allowed) return reply.code(403).send({ message: 'Ban khong co quyen xem CCCD' });
    if (!target.nationalIdEnc) return { nationalId: null };

    const nationalId = decryptText(target.nationalIdEnc);
    if (!isSelf) {
      await recordAudit(request, {
        action: 'NATIONAL_ID_VIEWED',
        entityType: 'Employee',
        entityId: target.id,
        summary: 'Xem số CCCD của nhân viên',
      });
    }
    return { nationalId };
  });
}
