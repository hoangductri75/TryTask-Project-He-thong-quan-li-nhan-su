import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { formatIssues } from '../../lib/validation.js';
import { authenticate } from '../../middlewares/auth.js';
import { orgOf, requireOrg } from '../orgs/access.js';

const idParams = z.object({ id: z.string().uuid() });

const positionBody = z.object({
  title: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).nullable().optional(),
});

const createSchema = positionBody;
const updateSchema = positionBody.partial();

const positionSelect = {
  id: true,
  title: true,
  description: true,
  createdAt: true,
} as const;

export async function positionRoutes(app: FastifyInstance) {
  // ===== Danh sách chức vụ của tổ chức hiện tại (mọi thành viên) =====
  app.get('/positions', { preHandler: [authenticate, requireOrg()] }, async (request) => {
    const { orgId } = orgOf(request);
    const rows = await prisma.position.findMany({
      where: { orgId },
      orderBy: { title: 'asc' },
      select: {
        id: true,
        title: true,
        description: true,
        _count: { select: { employees: true } },
      },
    });

    return {
      positions: rows.map(({ _count, ...position }) => ({
        ...position,
        employeeCount: _count.employees,
      })),
    };
  });

  // ===== Tạo chức vụ =====
  app.post(
    '/positions',
    { preHandler: [authenticate, requireOrg('departments.manage')] },
    async (request, reply) => {
      const { orgId } = orgOf(request);
      const parsed = createSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send(formatIssues(parsed.error));
      }
      const { title, description } = parsed.data;

      const duplicate = await prisma.position.findFirst({ where: { orgId, title } });
      if (duplicate) {
        return reply.code(409).send({ message: 'Ten chuc vu da ton tai' });
      }

      const position = await prisma.position.create({
        data: { orgId, title, description: description ?? null },
        select: positionSelect,
      });

      return reply.code(201).send({ position });
    },
  );

  // ===== Sửa chức vụ =====
  app.patch(
    '/positions/:id',
    { preHandler: [authenticate, requireOrg('departments.manage')] },
    async (request, reply) => {
      const { orgId } = orgOf(request);
      const params = idParams.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ message: 'ID khong hop le' });
      }
      const parsed = updateSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send(formatIssues(parsed.error));
      }

      const { id } = params.data;
      const { title, description } = parsed.data;

      const existing = await prisma.position.findFirst({ where: { id, orgId } });
      if (!existing) {
        return reply.code(404).send({ message: 'Khong tim thay chuc vu' });
      }

      if (title !== undefined && title !== existing.title) {
        const duplicate = await prisma.position.findFirst({ where: { orgId, title } });
        if (duplicate) {
          return reply.code(409).send({ message: 'Ten chuc vu da ton tai' });
        }
      }

      const position = await prisma.position.update({
        where: { id },
        data: { title, description },
        select: positionSelect,
      });

      return { position };
    },
  );

  // ===== Xóa chức vụ =====
  app.delete(
    '/positions/:id',
    { preHandler: [authenticate, requireOrg('departments.manage')] },
    async (request, reply) => {
      const { orgId } = orgOf(request);
      const params = idParams.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ message: 'ID khong hop le' });
      }
      const { id } = params.data;

      const position = await prisma.position.findFirst({
        where: { id, orgId },
        select: { id: true, _count: { select: { employees: true } } },
      });
      if (!position) {
        return reply.code(404).send({ message: 'Khong tim thay chuc vu' });
      }

      if (position._count.employees > 0) {
        return reply.code(409).send({ message: 'Chuc vu dang co nhan vien, khong the xoa' });
      }

      await prisma.position.delete({ where: { id } });
      return reply.code(204).send();
    },
  );
}
