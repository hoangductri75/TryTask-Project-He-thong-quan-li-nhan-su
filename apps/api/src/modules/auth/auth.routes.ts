import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import argon2 from 'argon2';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { authenticate } from '../../middlewares/auth.js';

const loginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(200),
});

// Hash giả để thời gian phản hồi như nhau dù email có tồn tại hay không
const DUMMY_HASH = await argon2.hash('mat-khau-gia-khong-ai-dung');

export async function authRoutes(app: FastifyInstance) {
  // ===== Đăng nhập =====
  app.post(
    '/auth/login',
    {
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      const parsed = loginSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ message: 'Du lieu khong hop le' });
      }

      const { email, password } = parsed.data;

      const user = await prisma.user.findUnique({
        where: { email: email.toLowerCase() },
      });

      const passwordOk = await argon2.verify(
        user?.passwordHash ?? DUMMY_HASH,
        password,
      );

      if (!user || !passwordOk || !user.isActive) {
        return reply.code(401).send({ message: 'Email hoac mat khau khong dung' });
      }

      const accessToken = await reply.jwtSign({ sub: user.id, role: user.role });

      return {
        accessToken,
        user: { id: user.id, email: user.email, role: user.role },
      };
    },
  );

  // ===== Lấy thông tin người đang đăng nhập (cần token) =====
  app.get('/auth/me', { preHandler: authenticate }, async (request, reply) => {
    // request.user có được nhờ authenticate đã kiểm tra token
    const user = await prisma.user.findUnique({
      where: { id: request.user.sub },
      // Chỉ lấy những cột cần thiết, TUYỆT ĐỐI không lấy passwordHash
      select: { id: true, email: true, role: true, isActive: true },
    });

    if (!user || !user.isActive) {
      return reply.code(401).send({ message: 'Tai khoan khong con hieu luc' });
    }

    return { user: { id: user.id, email: user.email, role: user.role } };
  });
}