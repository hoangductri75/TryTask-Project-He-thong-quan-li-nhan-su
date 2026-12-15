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
import { orgOf, requireOrg } from '../orgs/access.js';

const TOKEN_MINUTES = 10; // mở khóa xem nhật ký có hiệu lực 10 phút
const MAX_FAILS = 5;
const LOCK_MINUTES = 15;

const pin = z.string().regex(/^\d{6}$/, 'Ma PIN gom dung 6 chu so');

function sign(payload: string): string {
  return createHmac('sha256', env.JWT_SECRET).update(`audit-pin:${payload}`).digest('base64url');
}

function issueToken(userId: string, orgId: string): { token: string; expiresAt: string } {
  const exp = Date.now() + TOKEN_MINUTES * 60_000;
  const payload = `${userId}.${orgId}.${exp}`;
  return { token: `${payload}.${sign(payload)}`, expiresAt: new Date(exp).toISOString() };
}

// Kiểm tra tiêu đề X-Audit-Token: đúng chữ ký, đúng người, đúng tổ chức, chưa hết hạn
export function auditTokenValid(request: FastifyRequest, orgId: string): boolean {
  const header = request.headers['x-audit-token'];
  if (typeof header !== 'string') return false;
  const parts = header.split('.');
  if (parts.length !== 4) return false;
  const [userId, tokenOrg, exp, sig] = parts;
  if (userId !== request.user.sub || tokenOrg !== orgId || Number(exp) < Date.now()) return false;
  const expected = sign(`${userId}.${tokenOrg}.${exp}`);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function auditPinRoutes(app: FastifyInstance) {
  app.addHook('onRequest', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store');
  });
  const guard = { preHandler: [authenticate, requireOrg()] };
  const NOT_OWNER = 'Ban khong co quyen thuc hien thao tac nay';

  app.get('/audit-pin', guard, async (request, reply) => {
    const access = orgOf(request);
    if (!access.isOwner) return reply.code(403).send({ message: NOT_OWNER });
    const [org, user] = await Promise.all([
      prisma.organization.findUnique({ where: { id: access.orgId }, select: { auditPinHash: true } }),
      prisma.user.findUnique({ where: { id: request.user.sub }, select: { passwordHash: true } }),
    ]);
    return { hasPin: !!org?.auditPinHash, canResetWithPassword: !!user?.passwordHash };
  });

  // Chủ sở hữu đặt mã PIN lần đầu, hoặc đổi (phải nhập mã cũ)
  app.post('/audit-pin', guard, async (request, reply) => {
    const access = orgOf(request);
    if (!access.isOwner) return reply.code(403).send({ message: NOT_OWNER });
    const parsed = z.object({ pin, currentPin: pin.optional() }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send(formatIssues(parsed.error));
    const org = await prisma.organization.findUnique({
      where: { id: access.orgId },
      select: { auditPinHash: true, auditPinLockedUntil: true },
    });
    if (!org) return reply.code(404).send({ message: 'Khong tim thay to chuc' });
    if (org.auditPinHash) {
      if (org.auditPinLockedUntil && org.auditPinLockedUntil > new Date()) {
        return reply.code(429).send({ message: 'Ma PIN bi khoa tam thoi, vui long thu lai sau' });
      }
      if (!parsed.data.currentPin || !(await argon2.verify(org.auditPinHash, parsed.data.currentPin))) {
        return reply.code(403).send({ message: 'Ma PIN hien tai khong dung' });
      }
    }
    await prisma.organization.update({
      where: { id: access.orgId },
      data: { auditPinHash: await argon2.hash(parsed.data.pin), auditPinFails: 0, auditPinLockedUntil: null },
    });
    await recordAudit(request, {
      action: 'AUDIT_PIN_CHANGED',
      orgId: access.orgId,
      entityType: 'Organization',
      entityId: access.orgId,
      summary: org.auditPinHash ? 'Đổi mã PIN nhật ký' : 'Đặt mã PIN nhật ký',
    });
    return issueToken(request.user.sub, access.orgId);
  });

  // Nhập PIN để mở khóa xem nhật ký
  app.post('/audit-pin/verify', guard, async (request, reply) => {
    const access = orgOf(request);
    if (!access.isOwner) return reply.code(403).send({ message: NOT_OWNER });
    const parsed = z.object({ pin }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send(formatIssues(parsed.error));
    const org = await prisma.organization.findUnique({
      where: { id: access.orgId },
      select: { auditPinHash: true, auditPinFails: true, auditPinLockedUntil: true },
    });
    if (!org?.auditPinHash) return reply.code(409).send({ message: 'Chua dat ma PIN' });
    if (org.auditPinLockedUntil && org.auditPinLockedUntil > new Date()) {
      return reply.code(429).send({ message: 'Ma PIN bi khoa tam thoi, vui long thu lai sau' });
    }
    if (!(await argon2.verify(org.auditPinHash, parsed.data.pin))) {
      const fails = org.auditPinFails + 1;
      const lock = fails >= MAX_FAILS;
      await prisma.organization.update({
        where: { id: access.orgId },
        data: {
          auditPinFails: lock ? 0 : fails,
          auditPinLockedUntil: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null,
        },
      });
      return reply.code(lock ? 429 : 403).send({
        message: lock ? 'Nhap sai qua nhieu lan, ma PIN bi khoa 15 phut' : 'Ma PIN khong dung',
      });
    }
    if (org.auditPinFails > 0) {
      await prisma.organization.update({ where: { id: access.orgId }, data: { auditPinFails: 0, auditPinLockedUntil: null } });
    }
    return issueToken(request.user.sub, access.orgId);
  });

  // Quên PIN: chủ sở hữu đặt lại bằng mật khẩu đăng nhập
  app.post('/audit-pin/reset', guard, async (request, reply) => {
    const access = orgOf(request);
    if (!access.isOwner) return reply.code(403).send({ message: NOT_OWNER });
    const parsed = z.object({ password: z.string().min(1).max(128), pin }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send(formatIssues(parsed.error));
    const user = await prisma.user.findUnique({ where: { id: request.user.sub }, select: { passwordHash: true } });
    if (!user?.passwordHash || !(await argon2.verify(user.passwordHash, parsed.data.password))) {
      return reply.code(403).send({ message: 'Mat khau khong dung' });
    }
    await prisma.organization.update({
      where: { id: access.orgId },
      data: { auditPinHash: await argon2.hash(parsed.data.pin), auditPinFails: 0, auditPinLockedUntil: null },
    });
    await recordAudit(request, {
      action: 'AUDIT_PIN_CHANGED',
      orgId: access.orgId,
      entityType: 'Organization',
      entityId: access.orgId,
      summary: 'Đặt lại mã PIN nhật ký bằng mật khẩu',
    });
    return issueToken(request.user.sub, access.orgId);
  });
}
