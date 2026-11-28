import { createHash, randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import argon2 from 'argon2';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { recordAudit } from '../../lib/audit.js';
import { sendMail } from '../../lib/mailer.js';
import { prisma } from '../../lib/prisma.js';
import { formatIssues } from '../../lib/validation.js';
import { tryLinkProfileByEmail } from './link-profile.js';

type EmailTokenKind = 'VERIFY_EMAIL' | 'RESET_PASSWORD';

const HOUR_MS = 60 * 60 * 1000;

const BAD_LINK = 'Lien ket khong hop le hoac da het han';

// Câu trả lời CHUNG cho mọi trường hợp, để không ai dò được email nào đã có tài khoản
const GENERIC_REGISTER = {
  message: 'Neu email hop le, chung toi da gui thu xac minh. Vui long kiem tra hop thu.',
};
const GENERIC_RESEND = {
  message: 'Neu tai khoan can xac minh, chung toi da gui lai thu. Vui long kiem tra hop thu.',
};
const GENERIC_FORGOT = {
  message: 'Neu email co tai khoan, chung toi da gui huong dan dat lai mat khau.',
};

const emailSchema = z.string().trim().email().max(254);
const passwordSchema = z.string().min(12).max(128);

const registerSchema = z.object({ email: emailSchema, password: passwordSchema });
const emailOnlySchema = z.object({ email: emailSchema });
const tokenSchema = z.object({ token: z.string().min(20).max(200) });
const resetSchema = z.object({ token: z.string().min(20).max(200), password: passwordSchema });

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 'P2002'
  );
}

// Tạo token mới (và vô hiệu hóa các token cũ cùng loại của người này). Trả về token THẬT để gửi qua email.
async function createEmailToken(
  userId: string,
  type: EmailTokenKind,
  ttlMs: number,
): Promise<string> {
  await prisma.emailToken.updateMany({
    where: { userId, type, usedAt: null },
    data: { usedAt: new Date() },
  });

  const token = randomBytes(32).toString('base64url');
  await prisma.emailToken.create({
    data: {
      userId,
      type,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + ttlMs),
    },
  });
  return token;
}

// "Đốt" một token hợp lệ (dùng một lần). Trả userId nếu hợp lệ, null nếu sai, đã dùng hoặc hết hạn.
async function consumeEmailToken(token: string, type: EmailTokenKind): Promise<string | null> {
  const record = await prisma.emailToken.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { id: true, userId: true, type: true, expiresAt: true, usedAt: true },
  });
  if (!record || record.type !== type || record.usedAt || record.expiresAt <= new Date()) {
    return null;
  }

  // Điều kiện usedAt: null bảo đảm nếu bấm hai lần cùng lúc thì chỉ một lần thành công
  const claimed = await prisma.emailToken.updateMany({
    where: { id: record.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  return claimed.count === 1 ? record.userId : null;
}

async function sendVerificationMail(email: string, token: string) {
  const link = `${env.APP_URL}/verify-email?token=${encodeURIComponent(token)}`;
  await sendMail({
    to: email,
    subject: 'Xác minh email tài khoản TryTask',
    text: [
      'Chào bạn,',
      '',
      'Bấm vào liên kết dưới đây để xác minh email (có hiệu lực 24 giờ):',
      link,
      '',
      'Nếu bạn không đăng ký tài khoản, hãy bỏ qua thư này.',
    ].join('\n'),
  });
}

async function sendResetMail(email: string, token: string) {
  const link = `${env.APP_URL}/reset-password?token=${encodeURIComponent(token)}`;
  await sendMail({
    to: email,
    subject: 'Đặt lại mật khẩu TryTask',
    text: [
      'Chào bạn,',
      '',
      'Bấm vào liên kết dưới đây để đặt mật khẩu mới (có hiệu lực 1 giờ):',
      link,
      '',
      'Nếu bạn không yêu cầu, hãy bỏ qua thư này. Mật khẩu hiện tại của bạn vẫn an toàn.',
    ].join('\n'),
  });
}

export async function registerRoutes(app: FastifyInstance) {
  // ===== Đăng ký bằng email =====
  app.post(
    '/auth/register',
    { config: { rateLimit: { max: 5, timeWindow: '1 hour' } } },
    async (request, reply) => {
      const parsed = registerSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send(formatIssues(parsed.error));
      }
      const email = parsed.data.email.toLowerCase();

      // Luôn băm mật khẩu (kể cả khi email đã tồn tại) để thời gian phản hồi như nhau
      const passwordHash = await argon2.hash(parsed.data.password);

      const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });

      if (!existing) {
        try {
          const user = await prisma.user.create({
            data: { email, passwordHash, selfRegistered: true },
            select: { id: true },
          });
          const token = await createEmailToken(user.id, 'VERIFY_EMAIL', 24 * HOUR_MS);
          await sendVerificationMail(email, token);

          await recordAudit(request, {
            action: 'USER_REGISTERED',
            actorUserId: user.id,
            actorEmail: email,
            entityType: 'User',
            entityId: user.id,
            summary: 'Đăng ký tài khoản bằng email',
          });
        } catch (err) {
          // Hai yêu cầu cùng email đến cùng lúc: coi như email đã tồn tại
          if (!isUniqueViolation(err)) throw err;
        }
      }

      return reply.code(202).send(GENERIC_REGISTER);
    },
  );

  // ===== Xác minh email (trang web gọi vào đây khi người dùng bấm liên kết trong thư) =====
  app.post(
    '/auth/verify-email',
    { config: { rateLimit: { max: 20, timeWindow: '1 hour' } } },
    async (request, reply) => {
      const parsed = tokenSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ message: BAD_LINK });
      }

      const userId = await consumeEmailToken(parsed.data.token, 'VERIFY_EMAIL');
      if (!userId) {
        return reply.code(400).send({ message: BAD_LINK });
      }

      const now = new Date();
      const user = await prisma.user.update({
        where: { id: userId },
        data: { emailVerifiedAt: now },
        select: { id: true, email: true, selfRegistered: true, emailVerifiedAt: true },
      });

      await recordAudit(request, {
        action: 'EMAIL_VERIFIED',
        actorUserId: user.id,
        actorEmail: user.email,
        entityType: 'User',
        entityId: user.id,
        summary: 'Xác minh email thành công',
      });

      // Email đã được chứng minh: thử gắn vào hồ sơ nhân viên có cùng email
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

      return { verified: true, linked };
    },
  );

  // ===== Gửi lại thư xác minh =====
  app.post(
    '/auth/resend-verification',
    { config: { rateLimit: { max: 5, timeWindow: '1 hour' } } },
    async (request, reply) => {
      const parsed = emailOnlySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send(formatIssues(parsed.error));
      }
      const email = parsed.data.email.toLowerCase();

      const user = await prisma.user.findUnique({
        where: { email },
        select: { id: true, selfRegistered: true, emailVerifiedAt: true, isActive: true },
      });

      if (user && user.isActive && user.selfRegistered && !user.emailVerifiedAt) {
        const token = await createEmailToken(user.id, 'VERIFY_EMAIL', 24 * HOUR_MS);
        await sendVerificationMail(email, token);
      }

      return reply.code(202).send(GENERIC_RESEND);
    },
  );

  // ===== Quên mật khẩu: gửi thư đặt lại =====
  app.post(
    '/auth/forgot-password',
    { config: { rateLimit: { max: 5, timeWindow: '1 hour' } } },
    async (request, reply) => {
      const parsed = emailOnlySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send(formatIssues(parsed.error));
      }
      const email = parsed.data.email.toLowerCase();

      const user = await prisma.user.findUnique({
        where: { email },
        select: { id: true, isActive: true },
      });

      if (user && user.isActive) {
        const token = await createEmailToken(user.id, 'RESET_PASSWORD', HOUR_MS);
        await sendResetMail(email, token);

        await recordAudit(request, {
          action: 'PASSWORD_RESET_REQUESTED',
          actorUserId: user.id,
          actorEmail: email,
          entityType: 'User',
          entityId: user.id,
          summary: 'Yêu cầu đặt lại mật khẩu',
        });
      }

      return reply.code(202).send(GENERIC_FORGOT);
    },
  );

  // ===== Đặt mật khẩu mới bằng liên kết trong thư =====
  app.post(
    '/auth/reset-password',
    { config: { rateLimit: { max: 10, timeWindow: '1 hour' } } },
    async (request, reply) => {
      const parsed = resetSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send(formatIssues(parsed.error));
      }

      const userId = await consumeEmailToken(parsed.data.token, 'RESET_PASSWORD');
      if (!userId) {
        return reply.code(400).send({ message: BAD_LINK });
      }

      const passwordHash = await argon2.hash(parsed.data.password);
      const current = await prisma.user.findUnique({
        where: { id: userId },
        select: { emailVerifiedAt: true },
      });

      // Bấm được liên kết trong thư nghĩa là chứng minh được sở hữu email, nên coi như đã xác minh
      const user = await prisma.user.update({
        where: { id: userId },
        data: { passwordHash, emailVerifiedAt: current?.emailVerifiedAt ?? new Date() },
        select: { id: true, email: true, selfRegistered: true, emailVerifiedAt: true },
      });

      // Thu hồi mọi phiên đăng nhập đang mở: nếu mật khẩu cũ bị lộ thì kẻ xấu cũng bị đá ra
      await prisma.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      await recordAudit(request, {
        action: 'PASSWORD_RESET',
        actorUserId: user.id,
        actorEmail: user.email,
        entityType: 'User',
        entityId: user.id,
        summary: 'Đặt lại mật khẩu thành công',
      });

      await tryLinkProfileByEmail(user);

      return reply.code(204).send();
    },
  );
}