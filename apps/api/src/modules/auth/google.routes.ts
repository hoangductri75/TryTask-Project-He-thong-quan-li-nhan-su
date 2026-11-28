import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import { OAuth2Client } from 'google-auth-library';
import type { TokenPayload } from 'google-auth-library';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { recordAudit } from '../../lib/audit.js';
import { prisma } from '../../lib/prisma.js';
import { tryLinkProfileByEmail } from './link-profile.js';
import { issueRefreshToken } from './refresh-token.js';
import { setRefreshCookie } from './session.js';

const bodySchema = z.object({ credential: z.string().min(20).max(4096) });

export async function googleRoutes(app: FastifyInstance) {
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const client = clientId ? new OAuth2Client(clientId) : null;

  app.post(
    '/auth/google',
    { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (request, reply) => {
      if (!client || !clientId) {
        return reply.code(503).send({ message: 'Dang nhap Google chua duoc cau hinh' });
      }

      const parsed = bodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ message: 'Du lieu khong hop le' });
      }

      // Kiểm tra chữ ký của Google và token này đúng là cấp cho ứng dụng của ta (audience)
      let payload: TokenPayload | undefined;
      try {
        const ticket = await client.verifyIdToken({
          idToken: parsed.data.credential,
          audience: clientId,
        });
        payload = ticket.getPayload();
      } catch {
        return reply.code(401).send({ message: 'Dang nhap Google khong hop le' });
      }

      // Chỉ tin khi Google xác nhận email này đã được xác minh
      if (!payload?.sub || !payload.email || payload.email_verified !== true) {
        return reply.code(401).send({ message: 'Tai khoan Google chua xac minh email' });
      }

      const email = payload.email.toLowerCase();
      const googleSub = payload.sub;

      let user = await prisma.user.findUnique({ where: { googleSub } });

      if (!user) {
        const byEmail = await prisma.user.findUnique({ where: { email } });

        if (byEmail) {
          // Tài khoản tự đăng ký chưa xác minh có thể do KẺ KHÁC tạo trước bằng email này:
          // xóa mật khẩu họ đã đặt, để chỉ người sở hữu email (qua Google) vào được
          const wipePassword = byEmail.selfRegistered && !byEmail.emailVerifiedAt;
          user = await prisma.user.update({
            where: { id: byEmail.id },
            data: {
              googleSub,
              emailVerifiedAt: byEmail.emailVerifiedAt ?? new Date(),
              ...(wipePassword ? { passwordHash: null } : {}),
            },
          });
        } else {
          user = await prisma.user.create({
            data: { email, googleSub, selfRegistered: true, emailVerifiedAt: new Date() },
          });
          await recordAudit(request, {
            action: 'USER_REGISTERED',
            actorUserId: user.id,
            actorEmail: email,
            entityType: 'User',
            entityId: user.id,
            summary: 'Đăng ký tài khoản bằng Google',
          });
        }
      }

      if (!user.isActive) {
        return reply.code(403).send({ message: 'Tai khoan da bi khoa' });
      }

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
      const refreshToken = await issueRefreshToken(user.id);
      setRefreshCookie(reply, refreshToken);

      await recordAudit(request, {
        action: 'GOOGLE_LOGIN',
        actorUserId: user.id,
        actorEmail: user.email,
        summary: 'Đăng nhập bằng Google',
      });

      return {
        accessToken,
        user: { id: user.id, email: user.email, role: user.role },
      };
    },
  );
}