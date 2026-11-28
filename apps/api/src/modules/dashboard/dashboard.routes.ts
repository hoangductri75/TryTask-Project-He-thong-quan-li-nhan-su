import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import type { Prisma } from '../../generated/prisma/client.js';
import { companyDateString, toDateOnlyUtc } from '../../config/time.js';
import { prisma } from '../../lib/prisma.js';
import { authenticate, requireRole } from '../../middlewares/auth.js';

export async function dashboardRoutes(app: FastifyInstance) {
  app.get(
    '/dashboard/stats',
    { preHandler: [authenticate, requireRole('MANAGER', 'HR', 'ADMIN')] },
    async (request, reply) => {
      const isManager = request.user.role === 'MANAGER';
      const me = await prisma.employee.findUnique({
        where: { userId: request.user.sub },
        select: { id: true },
      });
      if (isManager && !me) {
        return reply.code(404).send({ message: 'Tai khoan chua lien ket ho so nhan vien' });
      }

      // Quản lý chỉ thấy số liệu của nhóm mình; HR và ADMIN thấy toàn công ty
      const scope: Prisma.EmployeeWhereInput = isManager && me ? { managerId: me.id } : {};
      const todayDate = toDateOnlyUtc(companyDateString());

      const [totalEmployees, activeEmployees, onLeaveToday, checkedInToday, pendingApprovals] =
        await Promise.all([
          prisma.employee.count({ where: scope }),
          prisma.employee.count({ where: { ...scope, status: 'ACTIVE' } }),
          // Đơn nghỉ đã duyệt mà hôm nay nằm trong khoảng nghỉ
          prisma.leaveRequest.count({
            where: {
              status: 'APPROVED',
              startDate: { lte: todayDate },
              endDate: { gte: todayDate },
              employee: scope,
            },
          }),
          prisma.attendanceRecord.count({ where: { workDate: todayDate, employee: scope } }),
          // Đơn đang chờ, không tính đơn của chính mình (giống hộp thư duyệt)
          prisma.leaveRequest.count({
            where: {
              status: 'PENDING',
              employee: scope,
              ...(me ? { NOT: { employeeId: me.id } } : {}),
            },
          }),
        ]);

      // Thống kê theo phòng ban: chỉ cho HR và ADMIN
      let departmentCount: number | null = null;
      let byDepartment: { name: string; count: number }[] = [];
      if (!isManager) {
        const rows = await prisma.department.findMany({
          select: {
            name: true,
            _count: { select: { employees: { where: { status: 'ACTIVE' } } } },
          },
        });
        departmentCount = rows.length;
        byDepartment = rows
          .map((r) => ({ name: r.name, count: r._count.employees }))
          .filter((r) => r.count > 0)
          .sort((a, b) => b.count - a.count)
          .slice(0, 10);
      }

      return {
        scope: isManager ? 'TEAM' : 'COMPANY',
        totalEmployees,
        activeEmployees,
        onLeaveToday,
        checkedInToday,
        pendingApprovals,
        departmentCount,
        byDepartment,
      };
    },
  );
}