import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import argon2 from 'argon2';
import { z } from 'zod';
import { recordAudit } from '../../lib/audit.js';
import { prisma } from '../../lib/prisma.js';
import { formatIssues } from '../../lib/validation.js';
import { authenticate } from '../../middlewares/auth.js';
import { attachUserToEmployee, isTrustedEmail } from '../auth/link-profile.js';
import { covers, orgOf, requireOrg } from '../orgs/access.js';

const idParams = z.object({ id: z.string().uuid() });
const bodySchema = z.object({ roleId: z.string().uuid() });

export async function employeeAccountRoutes(app: FastifyInstance) {
  const guard = { preHandler: [authenticate, requireOrg('employees.manage', 'accounts.manage')] };

  // Các vai trò người này được phép cấp (không vượt quá quyền của chính họ, không có Chủ sở hữu)
  app.get('/employees/account-roles', guard, async (request) => {
    const access = orgOf(request);
    const roles = await prisma.orgRole.findMany({
      where: { orgId: access.orgId, isOwner: false },
      orderBy: { createdAt: 'asc' },
      select: { id: true, name: true, description: true, permissions: true },
    });
    return {
      roles: roles
        .filter((r) => covers(access, r.permissions))
        .map((r) => ({ id: r.id, name: r.name, description: r.description })),
    };
  });

  // Cấp tài khoản đăng nhập cho một nhân viên.
  // - Email chưa có tài khoản: tạo tài khoản mới với mật khẩu tạm.
  // - Email đã có tài khoản TryTask: liên kết tài khoản đó vào hồ sơ và đưa vào tổ chức (không đổi mật khẩu).
  app.post('/employees/:id/account', guard, async (request, reply) => {
    const access = orgOf(request);
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID khong hop le' });
    const parsed = bodySchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send(formatIssues(parsed.error));

    const role = await prisma.orgRole.findFirst({
      where: { id: parsed.data.roleId, orgId: access.orgId },
      select: { id: true, name: true, isOwner: true, permissions: true },
    });
    if (!role) return reply.code(404).send({ message: 'Khong tim thay vai tro' });
    // Chống leo thang: không cấp vai trò Chủ sở hữu, không cấp quyền mà mình không có
    if (role.isOwner || !covers(access, role.permissions)) {
      return reply.code(403).send({ message: 'Khong the cap quyen vuot qua quyen cua ban' });
    }

    // Chỉ tìm trong tổ chức của người gọi
    const employee = await prisma.employee.findFirst({
      where: { id: params.data.id, orgId: access.orgId },
      select: { id: true, orgId: true, email: true, status: true, userId: true },
    });
    if (!employee) return reply.code(404).send({ message: 'Khong tim thay nhan vien' });
    if (employee.userId) return reply.code(409).send({ message: 'Nhan vien da co tai khoan' });
    if (employee.status === 'RESIGNED') {
      return reply.code(400).send({ message: 'Nhan vien da nghi viec, khong the cap tai khoan' });
    }

    const existingUser = await prisma.user.findFirst({
      where: { email: { equals: employee.email, mode: 'insensitive' } },
      select: { id: true, email: true, isActive: true, selfRegistered: true, emailVerifiedAt: true },
    });

    // ===== Email đã có tài khoản: liên kết vào tổ chức =====
    if (existingUser) {
      if (!existingUser.isActive) {
        return reply.code(409).send({ message: 'Tai khoan nay dang bi khoa' });
      }
      if (!isTrustedEmail(existingUser)) {
        return reply.code(409).send({ message: 'Email nay da dang ky nhung chua xac minh' });
      }
      const ok = await attachUserToEmployee(existingUser.id, { id: employee.id, orgId: employee.orgId }, role.id);
      if (!ok) {
        return reply.code(409).send({ message: 'Tai khoan nay da co ho so khac trong to chuc' });
      }
      await recordAudit(request, {
        action: 'ACCOUNT_ISSUED',
        entityType: 'Employee',
        entityId: employee.id,
        summary: `Liên kết tài khoản có sẵn ${employee.email} (vai trò ${role.name})`,
      });
      return reply.code(200).send({
        email: employee.email,
        roleName: role.name,
        temporaryPassword: null,
        linkedExisting: true,
      });
    }

    // ===== Email chưa có tài khoản: tạo mới =====
    // Mật khẩu tạm ngẫu nhiên (16 ký tự); chỉ lưu bản hash, bản thật trả về đúng một lần
    const temporaryPassword = randomBytes(12).toString('base64url');
    const passwordHash = await argon2.hash(temporaryPassword);

    await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { email: employee.email, passwordHash, role: 'EMPLOYEE' },
        select: { id: true },
      });
      await tx.employee.update({ where: { id: employee.id }, data: { userId: user.id } });
      await tx.membership.create({ data: { orgId: access.orgId, userId: user.id, roleId: role.id } });
    });
    await recordAudit(request, {
      action: 'ACCOUNT_ISSUED',
      entityType: 'Employee',
      entityId: employee.id,
      summary: `Cấp tài khoản ${employee.email} (vai trò ${role.name})`,
    });
    reply.header('Cache-Control', 'no-store'); // không cho trình duyệt hay proxy lưu mật khẩu
    return reply.code(201).send({
      email: employee.email,
      roleName: role.name,
      temporaryPassword,
      linkedExisting: false,
    });
  });
}
