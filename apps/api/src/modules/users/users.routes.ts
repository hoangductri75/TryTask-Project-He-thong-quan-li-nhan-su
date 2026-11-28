import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import argon2 from 'argon2';
import { z } from 'zod';
import { recordAudit } from '../../lib/audit.js';
import { prisma } from '../../lib/prisma.js';
import { authenticate, requireRole } from '../../middlewares/auth.js';

const createUserSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(12).max(128),
  role: z.enum(['ADMIN', 'HR', 'MANAGER', 'EMPLOYEE']),
});

export async function userRoutes(app: FastifyInstance) {
  // Tạo tài khoản mới: phải đăng nhập VÀ phải là ADMIN
  app.post(
    '/users',
    { preHandler: [authenticate, requireRole('ADMIN')] },
    async (request, reply) => {
      const parsed = createUserSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Du lieu khong hop le',
          issues: parsed.error.issues.map((i) => ({
            field: i.path.join('.'),
            message: i.message,
          })),
        });
      }

      const { password, role } = parsed.data;
      const email = parsed.data.email.toLowerCase();

      // Email phải là duy nhất
      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) {
        return reply.code(409).send({ message: 'Email da duoc su dung' });
      }

      const passwordHash = await argon2.hash(password);

      const user = await prisma.user.create({
        data: { email, passwordHash, role },
        // Chỉ trả những cột an toàn, không bao giờ trả passwordHash
        select: { id: true, email: true, role: true, isActive: true, createdAt: true },
      });
            await recordAudit(request, {
        action: 'USER_CREATED',
        entityType: 'User',
        entityId: user.id,
        summary: `Tạo tài khoản ${user.email} (vai trò ${user.role})`,
      });
      return reply.code(201).send({ user });
    },
  );
}