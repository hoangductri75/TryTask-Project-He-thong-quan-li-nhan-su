import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import type { Prisma } from '../../generated/prisma/client.js';
import { companyDateString, toDateOnlyUtc } from '../../config/time.js';
import { prisma } from '../../lib/prisma.js';
import { authenticate } from '../../middlewares/auth.js';
import { orgOf, requireOrg } from '../orgs/access.js';

export async function dashboardRoutes(app: FastifyInstance) {
  app.get(
    '/dashboard/stats',
    {
      preHandler: [
        authenticate,
        requireOrg('leave.approve_team', 'leave.approve_all', 'employees.view_all', 'employees.manage'),
      ],
    },
    async (request, reply) => {
      const access = orgOf(request);
      // Người xem được toàn tổ chức: chủ sở hữu hoặc có quyền xem/quản lý nhân viên; còn lại chỉ thấy nhóm của mình
      const isManager = !(
        access.isOwner ||
        access.permissions.has('employees.view_all') ||
        access.permissions.has('employees.manage')
      );
      const me = await prisma.employee.findFirst({
        where: { userId: request.user.sub, orgId: access.orgId },
        select: { id: true },
      });
      if (isManager && !me) {
        return reply.code(404).send({ message: 'Tai khoan chua lien ket ho so nhan vien' });
      }

      // Quản lý chỉ thấy số liệu của nhóm mình; HR và ADMIN thấy toàn công ty
      const scope: Prisma.EmployeeWhereInput = isManager && me ? { orgId: access.orgId, managerId: me.id } : { orgId: access.orgId };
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
      let byDepartment: { id: string; name: string; count: number }[] = [];
      if (!isManager) {
        const rows = await prisma.department.findMany({
          where: { orgId: access.orgId },
          select: {
            id: true,
            name: true,
            _count: { select: { employees: { where: { status: 'ACTIVE' } } } },
          },
        });
        departmentCount = rows.length;
        byDepartment = rows
          .map((r) => ({ id: r.id, name: r.name, count: r._count.employees }))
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