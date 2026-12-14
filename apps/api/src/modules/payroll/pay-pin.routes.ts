import { createHmac, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import '@fastify/jwt';
import argon2 from 'argon2';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { recordAudit } from '../../lib/audit.js';
import { prisma } from '../../lib/prisma.js';
import { formatIssues } from '../../lib/validation.js';
import { authenticate } from '../../middlewares/auth.js';

const TOKEN_MINUTES = 10; // mở khóa xem lương có hiệu lực 10 phút
const MAX_FAILS = 5;
const LOCK_MINUTES = 15;

const pin = z.string().regex(/^\d{6}$/, 'Ma PIN gom dung 6 chu so');

function sign(payload: string): string {
  return createHmac('sha256', env.JWT_SECRET).update(`pay-pin:${payload}`).digest('base64url');
}

function issueToken(userId: string): { token: string; expiresAt: string } {
  const exp = Date.now() + TOKEN_MINUTES * 60_000;
  const payload = `${userId}.${exp}`;
  return { token: `${payload}.${sign(payload)}`, expiresAt: new Date(exp).toISOString() };
}

// Kiểm tra tiêu đề X-Pay-Token: đúng chữ ký, đúng người, chưa hết hạn
export function payTokenValid(request: FastifyRequest): boolean {
  const header = request.headers['x-pay-token'];
  if (typeof header !== 'string') return false;
  const parts = header.split('.');
  if (parts.length !== 3) return false;
  const [userId, exp, sig] = parts;
  if (userId !== request.user.sub || Number(exp) < Date.now()) return false;
  const expected = sign(`${userId}.${exp}`);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function payPinRoutes(app: FastifyInstance) {
  app.addHook('onRequest', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store');
  });
  const guard = { preHandler: [authenticate] };

  app.get('/me/pay-pin', guard, async (request) => {
    const u = await prisma.user.findUnique({
      where: { id: request.user.sub },
      select: { payPinHash: true, passwordHash: true },
    });
    return { hasPin: !!u?.payPinHash, canResetWithPassword: !!u?.passwordHash };
  });

  // Đặt mã PIN lần đầu, hoặc đổi (phải nhập mã cũ)
  app.post('/me/pay-pin', guard, async (request, reply) => {
    const parsed = z.object({ pin, currentPin: pin.optional() }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send(formatIssues(parsed.error));
    const user = await prisma.user.findUnique({
      where: { id: request.user.sub },
      select: { payPinHash: true, payPinLockedUntil: true },
    });
    if (!user) return reply.code(404).send({ message: 'Khong tim thay tai khoan' });
    if (user.payPinHash) {
      if (user.payPinLockedUntil && user.payPinLockedUntil > new Date()) {
        return reply.code(429).send({ message: 'Ma PIN bi khoa tam thoi, vui long thu lai sau' });
      }
      if (!parsed.data.currentPin || !(await argon2.verify(user.payPinHash, parsed.data.currentPin))) {
        return reply.code(403).send({ message: 'Ma PIN hien tai khong dung' });
      }
    }
    await prisma.user.update({
      where: { id: request.user.sub },
      data: { payPinHash: await argon2.hash(parsed.data.pin), payPinFails: 0, payPinLockedUntil: null },
    });
    await recordAudit(request, {
      action: 'PAY_PIN_CHANGED',
      entityType: 'User',
      entityId: request.user.sub,
      summary: user.payPinHash ? 'Đổi mã PIN xem lương' : 'Đặt mã PIN xem lương',
    });
    return { ...issueToken(request.user.sub) };
  });

  // Nhập PIN để mở khóa xem lương
  app.post('/me/pay-pin/verify', guard, async (request, reply) => {
    const parsed = z.object({ pin }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send(formatIssues(parsed.error));
    const user = await prisma.user.findUnique({
      where: { id: request.user.sub },
      select: { payPinHash: true, payPinFails: true, payPinLockedUntil: true },
    });
    if (!user?.payPinHash) return reply.code(409).send({ message: 'Chua dat ma PIN' });
    if (user.payPinLockedUntil && user.payPinLockedUntil > new Date()) {
      return reply.code(429).send({ message: 'Ma PIN bi khoa tam thoi, vui long thu lai sau' });
    }
    if (!(await argon2.verify(user.payPinHash, parsed.data.pin))) {
      const fails = user.payPinFails + 1;
      const lock = fails >= MAX_FAILS;
      await prisma.user.update({
        where: { id: request.user.sub },
        data: {
          payPinFails: lock ? 0 : fails,
          payPinLockedUntil: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null,
        },
      });
      return reply.code(lock ? 429 : 403).send({
        message: lock ? 'Nhap sai qua nhieu lan, ma PIN bi khoa 15 phut' : 'Ma PIN khong dung',
      });
    }
    if (user.payPinFails > 0) {
      await prisma.user.update({ where: { id: request.user.sub }, data: { payPinFails: 0, payPinLockedUntil: null } });
    }
    return { ...issueToken(request.user.sub) };
  });

  // Quên PIN: đặt lại bằng mật khẩu đăng nhập
  app.post('/me/pay-pin/reset', guard, async (request, reply) => {
    const parsed = z.object({ password: z.string().min(1).max(128), pin }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send(formatIssues(parsed.error));
    const user = await prisma.user.findUnique({
      where: { id: request.user.sub },
      select: { passwordHash: true },
    });
    if (!user?.passwordHash || !(await argon2.verify(user.passwordHash, parsed.data.password))) {
      return reply.code(403).send({ message: 'Mat khau khong dung' });
    }
    await prisma.user.update({
      where: { id: request.user.sub },
      data: { payPinHash: await argon2.hash(parsed.data.pin), payPinFails: 0, payPinLockedUntil: null },
    });
    await recordAudit(request, {
      action: 'PAY_PIN_CHANGED',
      entityType: 'User',
      entityId: request.user.sub,
      summary: 'Đặt lại mã PIN xem lương bằng mật khẩu',
    });
    return { ...issueToken(request.user.sub) };
  });
}
