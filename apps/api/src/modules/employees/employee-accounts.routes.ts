import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import argon2 from 'argon2';
import { recordAudit } from '../../lib/audit.js';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { formatIssues } from '../../lib/validation.js';
import { authenticate, requireRole } from '../../middlewares/auth.js';

const idParams = z.object({ id: z.string().uuid() });
const bodySchema = z.object({ role: z.enum(['ADMIN', 'HR', 'MANAGER', 'EMPLOYEE']) });

export async function employeeAccountRoutes(app: FastifyInstance) {
  // Cấp tài khoản đăng nhập cho một nhân viên (ADMIN, HR)
  app.post(
    '/employees/:id/account',
    { preHandler: [authenticate, requireRole('ADMIN', 'HR')] },
    async (request, reply) => {
      const params = idParams.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ message: 'ID khong hop le' });
      }
      const parsed = bodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send(formatIssues(parsed.error));
      }
      const { role } = parsed.data;

      // HR chỉ được cấp Nhân viên hoặc Quản lý, tránh tự nâng quyền
      if (request.user.role === 'HR' && role !== 'EMPLOYEE' && role !== 'MANAGER') {
        return reply
          .code(403)
          .send({ message: 'Ban chi duoc cap vai tro Nhan vien hoac Quan ly' });
      }

      const employee = await prisma.employee.findUnique({
        where: { id: params.data.id },
        select: { id: true, email: true, status: true, userId: true },
      });
      if (!employee) {
        return reply.code(404).send({ message: 'Khong tim thay nhan vien' });
      }
      if (employee.userId) {
        return reply.code(409).send({ message: 'Nhan vien da co tai khoan' });
      }
      if (employee.status === 'RESIGNED') {
        return reply.code(400).send({ message: 'Nhan vien da nghi viec, khong the cap tai khoan' });
      }

      const existingUser = await prisma.user.findUnique({
        where: { email: employee.email },
        select: { id: true },
      });
      if (existingUser) {
        return reply.code(409).send({ message: 'Email nay da co tai khoan' });
      }

      // Mật khẩu tạm ngẫu nhiên (16 ký tự); chỉ lưu bản hash, bản thật trả về đúng một lần
      const temporaryPassword = randomBytes(12).toString('base64url');
      const passwordHash = await argon2.hash(temporaryPassword);

      // Transaction: tạo tài khoản VÀ gắn vào hồ sơ, hoặc không làm gì cả
      await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: { email: employee.email, passwordHash, role },
          select: { id: true },
        });
        await tx.employee.update({ where: { id: employee.id }, data: { userId: user.id } });
      });
            await recordAudit(request, {
        action: 'ACCOUNT_ISSUED',
        entityType: 'Employee',
        entityId: employee.id,
        summary: `Cấp tài khoản ${employee.email} (vai trò ${role})`,
      });
      reply.header('Cache-Control', 'no-store'); // không cho trình duyệt hay proxy lưu mật khẩu
      return reply.code(201).send({ email: employee.email, role, temporaryPassword });
    },
  );
}