import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { recordAudit } from '../../lib/audit.js';
import { prisma } from '../../lib/prisma.js';
import { authenticate } from '../../middlewares/auth.js';
import { addMonths } from '../billing/pricing.js';
import { accessUntilOf } from '../billing/subscription.js';
import { requirePlatformAdmin } from './admin.routes.js';

const idParams = z.object({ id: z.string().uuid() });
const rejectBody = z.object({ reason: z.string().trim().min(3).max(500) });

export async function adminPaymentRoutes(app: FastifyInstance) {
  const pre = [authenticate, requirePlatformAdmin];

  // Danh sách đơn (không kèm ảnh bill cho nhẹ); đơn chờ duyệt lên đầu
  app.get('/admin/payments', { preHandler: pre }, async () => {
    const list = await prisma.paymentRequest.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        orgId: true,
        requestedBy: true,
        months: true,
        maxEmployees: true,
        amount: true,
        discountPercent: true,
        note: true,
        status: true,
        rejectReason: true,
        createdAt: true,
        reviewedAt: true,
      },
    });
    const orgs = await prisma.organization.findMany({
      where: { id: { in: [...new Set(list.map((p) => p.orgId))] } },
      select: { id: true, name: true },
    });
    const users = await prisma.user.findMany({
      where: { id: { in: [...new Set(list.map((p) => p.requestedBy))] } },
      select: { id: true, email: true },
    });
    const orgName = new Map(orgs.map((o) => [o.id, o.name]));
    const email = new Map(users.map((u) => [u.id, u.email]));

    const items = list.map((p) => ({
      ...p,
      orgName: orgName.get(p.orgId) ?? '(da xoa)',
      requesterEmail: email.get(p.requestedBy) ?? null,
    }));
    items.sort((a, b) => Number(b.status === 'PENDING') - Number(a.status === 'PENDING'));
    return { payments: items };
  });

  // Ảnh bill của một đơn
  app.get('/admin/payments/:id/bill', { preHandler: pre }, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'Du lieu khong hop le' });
    const pay = await prisma.paymentRequest.findUnique({
      where: { id: params.data.id },
      select: { billImage: true },
    });
    if (!pay) return reply.code(404).send({ message: 'Khong tim thay don' });
    return { billImage: pay.billImage };
  });

  // Xác nhận đã nhận tiền: cộng hạn dùng, nâng gói
  app.post('/admin/payments/:id/confirm', { preHandler: pre }, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'Du lieu khong hop le' });
    const pay = await prisma.paymentRequest.findUnique({ where: { id: params.data.id } });
    if (!pay) return reply.code(404).send({ message: 'Khong tim thay don' });
    if (pay.status !== 'PENDING') return reply.code(409).send({ message: 'Don da duoc xu ly' });

    const org = await prisma.organization.findUnique({ where: { id: pay.orgId } });
    if (!org) return reply.code(404).send({ message: 'Khong tim thay to chuc' });

    // Còn hạn thì cộng nối tiếp từ ngày hết hạn; đã hết hạn thì tính từ hôm nay
    const now = new Date();
    const until = accessUntilOf(org);
    const base = until && until.getTime() > now.getTime() ? until : now;

    await prisma.$transaction([
      prisma.organization.update({
        where: { id: org.id },
        data: { paidUntil: addMonths(base, pay.months), maxEmployees: pay.maxEmployees },
      }),
      prisma.paymentRequest.update({
        where: { id: pay.id },
        data: { status: 'CONFIRMED', reviewedAt: now, reviewedBy: request.user.sub },
      }),
    ]);

    await recordAudit(request, {
      action: 'PAYMENT_CONFIRMED',
      orgId: org.id,
      actorUserId: request.user.sub,
      entityType: 'PaymentRequest',
      entityId: pay.id,
      summary: `Xác nhận thanh toán ${pay.months} tháng cho ${org.name}`,
    });
    return reply.code(204).send();
  });

  // Từ chối đơn (kèm lý do)
  app.post('/admin/payments/:id/reject', { preHandler: pre }, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    const body = rejectBody.safeParse(request.body);
    if (!params.success || !body.success) {
      return reply.code(400).send({ message: 'Du lieu khong hop le' });
    }
    const pay = await prisma.paymentRequest.findUnique({ where: { id: params.data.id } });
    if (!pay) return reply.code(404).send({ message: 'Khong tim thay don' });
    if (pay.status !== 'PENDING') return reply.code(409).send({ message: 'Don da duoc xu ly' });

    await prisma.paymentRequest.update({
      where: { id: pay.id },
      data: {
        status: 'REJECTED',
        rejectReason: body.data.reason,
        reviewedAt: new Date(),
        reviewedBy: request.user.sub,
      },
    });
    await recordAudit(request, {
      action: 'PAYMENT_REJECTED',
      orgId: pay.orgId,
      actorUserId: request.user.sub,
      entityType: 'PaymentRequest',
      entityId: pay.id,
      summary: `Từ chối đơn thanh toán: ${body.data.reason}`,
    });
    return reply.code(204).send();
  });
}