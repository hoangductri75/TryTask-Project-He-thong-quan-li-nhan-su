import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { recordAudit } from '../../lib/audit.js';
import { prisma } from '../../lib/prisma.js';
import { authenticate } from '../../middlewares/auth.js';
import { loadAccess } from '../orgs/access.js';
import { TIERS, discountPercent, quote } from './pricing.js';
import { accessUntilOf, subscriptionPlan } from './subscription.js';
import { storageStatus } from '../../lib/storage-quota.js';

const orgParams = z.object({ orgId: z.string().uuid() });
const createBody = z.object({
  months: z.number().int(),
  maxEmployees: z.number().int(),
  note: z.string().trim().max(500).optional(),
  billImage: z
    .string()
    .max(2_800_000)
    .regex(/^data:image\/(jpeg|png|webp);base64,/),
});

// Chỉ chủ sở hữu (hoặc người có quyền quản lý tổ chức) được xem/thanh toán.
// KHÔNG dùng requireOrg: tổ chức đã hết hạn hoặc bị khóa vẫn phải vào được trang thanh toán.
async function ownerAccess(userId: string, orgId: string) {
  const access = await loadAccess(userId, orgId);
  if (!access) return null;
  return access.isOwner || access.permissions.has('org.manage') ? access : null;
}

export async function billingRoutes(app: FastifyInstance) {
  // Bảng giá và bảng giảm giá (một nguồn duy nhất cho giao diện)
  app.get('/billing/plans', { preHandler: [authenticate] }, async () => ({
    tiers: TIERS,
    discounts: Array.from({ length: 40 }, (_, i) => {
      const months = (i + 1) * 3;
      return { months, percent: discountPercent(months) };
    }),
  }));

  // Tình trạng gói + lịch sử đơn thanh toán của tổ chức
  app.get('/orgs/:orgId/billing', { preHandler: [authenticate] }, async (request, reply) => {
    const params = orgParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'Du lieu khong hop le' });
    const { orgId } = params.data;
    if (!(await ownerAccess(request.user.sub, orgId))) {
      return reply.code(403).send({ message: 'Chi chu so huu moi xem duoc goi va thanh toan' });
    }

    const org = await prisma.organization.findUnique({ where: { id: orgId } });
    if (!org) return reply.code(404).send({ message: 'Khong tim thay to chuc' });
    const employeeCount = await prisma.employee.count({ where: { orgId } });
    const storage = await storageStatus(orgId);
    const payments = await prisma.paymentRequest.findMany({
      where: { orgId },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: {
        id: true,
        months: true,
        maxEmployees: true,
        amount: true,
        discountPercent: true,
        status: true,
        rejectReason: true,
        note: true,
        createdAt: true,
        reviewedAt: true,
      },
    });

    return {
      org: {
        id: org.id,
        name: org.name,
        plan: subscriptionPlan(org),
        trialEndsAt: org.trialEndsAt,
        paidUntil: org.paidUntil,
        accessUntil: accessUntilOf(org),
        maxEmployees: org.maxEmployees,
        isDefault: org.isDefault,
      },
      employeeCount,
      storage,
      payments,
    };
  });

  // Gửi đơn thanh toán (kèm ảnh bill dạng data URL đã thu nhỏ ở trình duyệt)
  app.post(
    '/orgs/:orgId/payments',
    {
      preHandler: [authenticate],
      bodyLimit: 3 * 1024 * 1024,
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      const params = orgParams.safeParse(request.params);
      const body = createBody.safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.code(400).send({ message: 'Du lieu khong hop le' });
      }
      const { orgId } = params.data;
      if (!(await ownerAccess(request.user.sub, orgId))) {
        return reply.code(403).send({ message: 'Chi chu so huu moi gui duoc don thanh toan' });
      }

      const org = await prisma.organization.findUnique({ where: { id: orgId } });
      if (!org) return reply.code(404).send({ message: 'Khong tim thay to chuc' });
      if (org.isDefault) {
        return reply.code(400).send({ message: 'To chuc nay duoc mien phi' });
      }

      const price = quote(body.data.maxEmployees, body.data.months);
      if (!price) return reply.code(400).send({ message: 'Goi hoac so thang khong hop le' });

      const employeeCount = await prisma.employee.count({ where: { orgId } });
      if (employeeCount > body.data.maxEmployees) {
        return reply.code(400).send({ message: 'So nhan vien hien tai vuot qua goi da chon' });
      }

      const pending = await prisma.paymentRequest.count({ where: { orgId, status: 'PENDING' } });
      if (pending > 0) {
        return reply.code(409).send({ message: 'Dang co don cho duyet, vui long cho xac nhan' });
      }

      const created = await prisma.paymentRequest.create({
        data: {
          orgId,
          requestedBy: request.user.sub,
          months: price.months,
          maxEmployees: body.data.maxEmployees,
          amount: price.amount,
          discountPercent: price.percent,
          note: body.data.note ?? null,
          billImage: body.data.billImage,
        },
        select: { id: true },
      });

      await recordAudit(request, {
        action: 'PAYMENT_REQUESTED',
        actorUserId: request.user.sub,
        entityType: 'PaymentRequest',
        entityId: created.id,
        summary: `Gửi đơn thanh toán ${price.months} tháng, ${price.amount} đồng cho ${org.name}`,
      });

      return reply.code(201).send({ id: created.id });
    },
  );
}