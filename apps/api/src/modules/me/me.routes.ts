import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import { prisma } from '../../lib/prisma.js';
import { authenticate } from '../../middlewares/auth.js';
import { employeeSelect, serialize } from '../employees/employees.routes.js';

export async function meRoutes(app: FastifyInstance) {
  app.get('/me/employee', { preHandler: authenticate }, async (request, reply) => {
    // Tìm hồ sơ gắn với tài khoản đang đăng nhập (lấy từ token, không nhận ID từ client)
    const row = await prisma.employee.findFirst({
      where: {
        userId: request.user.sub,
        ...(typeof request.headers['x-org-id'] === 'string' ? { orgId: request.headers['x-org-id'] } : {}),
      },
      select: employeeSelect,
    });
    if (!row) {
      return reply.code(404).send({ message: 'Tai khoan chua lien ket ho so nhan vien' });
    }
    return { employee: serialize(row) };
  });
}