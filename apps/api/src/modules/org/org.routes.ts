import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import { prisma } from '../../lib/prisma.js';
import { authenticate } from '../../middlewares/auth.js';
import { orgOf, requireOrg } from '../orgs/access.js';

export async function orgRoutes(app: FastifyInstance) {
  // Mọi người đã đăng nhập đều xem được sơ đồ tổ chức, nhưng chỉ với thông tin công khai trong công ty
  app.get('/org-chart', { preHandler: [authenticate, requireOrg()] }, async (request) => {
    const rows = await prisma.employee.findMany({
      where: { orgId: orgOf(request).orgId, status: { not: 'RESIGNED' } }, // người đã nghỉ việc không hiện trên sơ đồ
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
      take: 1000, // giới hạn an toàn
      select: {
        id: true,
        employeeCode: true,
        fullName: true,
        managerId: true,
        department: { select: { name: true } },
        position: { select: { title: true } },
      },
    });

    return {
      employees: rows.map((r) => ({
        id: r.id,
        employeeCode: r.employeeCode,
        fullName: r.fullName,
        managerId: r.managerId,
        department: r.department?.name ?? null,
        position: r.position?.title ?? null,
      })),
    };
  });
}