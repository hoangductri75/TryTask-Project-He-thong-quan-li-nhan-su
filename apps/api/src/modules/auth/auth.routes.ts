import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import '@fastify/cookie';
import argon2 from 'argon2';
import { z } from 'zod';
import { recordAudit } from '../../lib/audit.js';
import { prisma } from '../../lib/prisma.js';
import { authenticate } from '../../middlewares/auth.js';
import { tryLinkProfileByEmail } from './link-profile.js';
import { issueRefreshToken, revokeRefreshToken, rotateRefreshToken } from './refresh-token.js';
import { REFRESH_COOKIE, setRefreshCookie } from './session.js';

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

      // Tài khoản chỉ dùng Google không có mật khẩu: so với hash giả nên chắc chắn thất bại
      const passwordOk = await argon2.verify(user?.passwordHash ?? DUMMY_HASH, password);

      if (!user || !passwordOk || !user.isActive) {
        await recordAudit(request, {
          action: 'LOGIN_FAILED',
          actorEmail: email,
          summary: 'Đăng nhập thất bại',
        });
        return reply.code(401).send({ message: 'Email hoac mat khau khong dung' });
      }

      // Tài khoản tự đăng ký phải xác minh email trước khi đăng nhập
      if (user.selfRegistered && !user.emailVerifiedAt) {
        return reply.code(403).send({ message: 'Email chua duoc xac minh' });
      }

      // Tự liên kết hồ sơ nhân viên nếu email trùng (phòng khi HR tạo hồ sơ sau khi người này đăng ký)
      const linked = await tryLinkProfileByEmail(user);
      if (linked) {
        await recordAudit(request, {
          action: 'PROFILE_LINKED',
          actorUserId: user.id,
          actorEmail: user.email,
          entityType: 'User',
          entityId: user.id,
          summary: 'Tự liên kết hồ sơ nhân viên theo email',
        });
      }

      const accessToken = await reply.jwtSign({ sub: user.id, role: user.role });

      // Cấp refresh token và gửi bằng cookie
      const refreshToken = await issueRefreshToken(user.id);
      setRefreshCookie(reply, refreshToken);

      await recordAudit(request, {
        action: 'LOGIN_SUCCESS',
        actorUserId: user.id,
        actorEmail: user.email,
        summary: 'Đăng nhập thành công',
      });

      return {
        accessToken,
        user: { id: user.id, email: user.email, role: user.role, isPlatformAdmin: user.isPlatformAdmin },
      };
    },
  );

  // ===== Đổi refresh token lấy access token mới =====
  app.post(
    '/auth/refresh',
    {
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      const token = request.cookies[REFRESH_COOKIE];
      if (!token) {
        return reply.code(401).send({ message: 'Chua dang nhap' });
      }

      const rotated = await rotateRefreshToken(token);
      if (!rotated) {
        return reply.code(401).send({ message: 'Phien dang nhap khong hop le' });
      }

      const user = await prisma.user.findUnique({
        where: { id: rotated.userId },
        select: { id: true, email: true, role: true, isActive: true, isPlatformAdmin: true },
      });

      // Tài khoản bị khóa/xóa: thu hồi token vừa cấp và từ chối
      if (!user || !user.isActive) {
        await revokeRefreshToken(rotated.newToken);
        return reply.code(401).send({ message: 'Tai khoan khong con hieu luc' });
      }

      setRefreshCookie(reply, rotated.newToken);
      const accessToken = await reply.jwtSign({ sub: user.id, role: user.role });

      return {
        accessToken,
        user: { id: user.id, email: user.email, role: user.role, isPlatformAdmin: user.isPlatformAdmin },
      };
    },
  );

  // ===== Đăng xuất: thu hồi refresh token và xóa cookie =====
  app.post('/auth/logout', async (request, reply) => {
    const token = request.cookies[REFRESH_COOKIE];
    if (token) {
      await revokeRefreshToken(token);
    }
    reply.clearCookie(REFRESH_COOKIE, { path: '/auth' });
    return reply.code(204).send();
  });

  // ===== Lấy thông tin người đang đăng nhập (cần access token) =====
  app.get('/auth/me', { preHandler: authenticate }, async (request, reply) => {
    const user = await prisma.user.findUnique({
      where: { id: request.user.sub },
      select: { id: true, email: true, role: true, isActive: true, isPlatformAdmin: true },
    });

    if (!user || !user.isActive) {
      return reply.code(401).send({ message: 'Tai khoan khong con hieu luc' });
    }

    return { user: { id: user.id, email: user.email, role: user.role, isPlatformAdmin: user.isPlatformAdmin } };
  });
}