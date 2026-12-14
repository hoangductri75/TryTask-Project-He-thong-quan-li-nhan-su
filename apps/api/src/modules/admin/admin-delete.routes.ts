import { rm } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import { z } from 'zod';
import { recordAudit } from '../../lib/audit.js';
import { prisma } from '../../lib/prisma.js';
import { formatIssues } from '../../lib/validation.js';
import { authenticate } from '../../middlewares/auth.js';
import { requirePlatformAdmin } from './admin.routes.js';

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

      // Ghi nhớ các file đính kèm để dọn sau khi xóa dữ liệu
      const files = await prisma.supportMessage.findMany({
        where: { orgId, filePath: { not: null } },
        select: { filePath: true },
      });

      await prisma.$transaction(
        async (tx) => {
          await tx.taskComment.deleteMany({ where: { task: { orgId } } });
          await tx.task.deleteMany({ where: { orgId } });
          await tx.notification.deleteMany({ where: { orgId } });
          await tx.conversation.deleteMany({ where: { orgId } }); // thành viên và tin nhắn xóa theo

          await tx.payslipItem.deleteMany({ where: { payslip: { period: { orgId } } } });
          await tx.payslip.deleteMany({ where: { period: { orgId } } });
          await tx.payslip.deleteMany({ where: { employee: { orgId } } });
          await tx.payrollPeriod.deleteMany({ where: { orgId } });

          await tx.salaryItem.deleteMany({ where: { profile: { employee: { orgId } } } });
          await tx.salaryProfile.deleteMany({ where: { employee: { orgId } } });
          await tx.attendanceRecord.deleteMany({ where: { employee: { orgId } } });
          await tx.leaveRequest.deleteMany({ where: { employee: { orgId } } });

          await tx.employee.updateMany({ where: { orgId }, data: { managerId: null } });
          await tx.employee.deleteMany({ where: { orgId } });
          await tx.department.updateMany({ where: { orgId }, data: { parentId: null } });
          await tx.department.deleteMany({ where: { orgId } });
          await tx.position.deleteMany({ where: { orgId } });

          await tx.announcement.deleteMany({ where: { orgId } });
          await tx.membership.deleteMany({ where: { orgId } });
          await tx.orgRole.deleteMany({ where: { orgId } });
          await tx.paymentRequest.deleteMany({ where: { orgId } });
          await tx.supportMessage.deleteMany({ where: { orgId } });
          await tx.auditLog.deleteMany({ where: { orgId } });
          await tx.organization.delete({ where: { id: orgId } });
        },
        { timeout: 60_000 },
      );

      // Dọn file đính kèm (lỗi ở đây không làm hỏng việc xóa)
      const uploadRoot = process.env.UPLOAD_DIR ?? 'uploads';
      for (const f of files) {
        if (!f.filePath) continue;
        try {
          await rm(f.filePath, { force: true });
          await rm(join(uploadRoot, 'support', basename(f.filePath)), { force: true });
        } catch {
          request.log.warn('Khong xoa duoc file dinh kem cua to chuc da xoa');
        }
      }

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