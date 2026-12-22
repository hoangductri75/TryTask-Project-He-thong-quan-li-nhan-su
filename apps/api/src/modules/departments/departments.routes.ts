import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { formatIssues } from '../../lib/validation.js';
import { authenticate } from '../../middlewares/auth.js';
import { orgOf, requireOrg } from '../orgs/access.js';

const idParams = z.object({ id: z.string().uuid() });
//Qtac ktra dlieu
const departmentBody = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).nullable().optional(),
  parentId: z.string().uuid().nullable().optional(),
});

const createSchema = departmentBody;
// Khi sửa: mọi trường đều không bắt buộc, chỉ gửi trường nào cần đổi
const updateSchema = departmentBody.partial();

const departmentSelect = {
  id: true,
  name: true,
  description: true,
  parentId: true,
  createdAt: true,
} as const;

// Kiểm tra vòng lặp: không được chọn phòng ban CON (hoặc cháu...) làm phòng ban CHA
async function wouldCreateCycle(
  orgId: string,
  departmentId: string,
  newParentId: string,
): Promise<boolean> {
  let currentId: string | null = newParentId;
  while (currentId) {
    if (currentId === departmentId) return true;
    const parent: { parentId: string | null } | null = await prisma.department.findFirst({
      where: { id: currentId, orgId },
      select: { parentId: true },
    });
    currentId = parent?.parentId ?? null;
  }
  return false;
}

export async function departmentRoutes(app: FastifyInstance) {
  // ===== Danh sách phòng ban của tổ chức hiện tại (mọi thành viên) =====
  app.get('/departments', { preHandler: [authenticate, requireOrg()] }, async (request) => {
    const { orgId } = orgOf(request);
    const rows = await prisma.department.findMany({
      where: { orgId },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        description: true,
        parentId: true,
        _count: { select: { employees: true } },
      },
    });

    return {
      departments: rows.map(({ _count, ...department }) => ({
        ...department,
        employeeCount: _count.employees,
      })),
    };
  });

  // ===== Tạo phòng ban =====
  app.post(
    '/departments',
    { preHandler: [authenticate, requireOrg('departments.manage')] },
    async (request, reply) => {
      const { orgId } = orgOf(request);
      const parsed = createSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send(formatIssues(parsed.error));
      }
      const { name, description, parentId } = parsed.data;

      const duplicate = await prisma.department.findFirst({ where: { orgId, name } });
      if (duplicate) {
        return reply.code(409).send({ message: 'Ten phong ban da ton tai' });
      }

      if (parentId) {
        const parent = await prisma.department.findFirst({ where: { id: parentId, orgId } });
        if (!parent) {
          return reply.code(400).send({ message: 'Phong ban cha khong ton tai' });
        }
      }

      const department = await prisma.department.create({
        data: { orgId, name, description: description ?? null, parentId: parentId ?? null },
        select: departmentSelect,
      });

      return reply.code(201).send({ department });
    },
  );

  // ===== Sửa phòng ban =====
  app.patch(
    '/departments/:id',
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
      const { name, description, parentId } = parsed.data;

      const existing = await prisma.department.findFirst({ where: { id, orgId } });
      if (!existing) {
        return reply.code(404).send({ message: 'Khong tim thay phong ban' });
      }

      if (name !== undefined && name !== existing.name) {
        const duplicate = await prisma.department.findFirst({ where: { orgId, name } });
        if (duplicate) {
          return reply.code(409).send({ message: 'Ten phong ban da ton tai' });
        }
      }

      if (parentId) {
        if (parentId === id) {
          return reply.code(400).send({ message: 'Phong ban khong the la cha cua chinh no' });
        }
        const parent = await prisma.department.findFirst({ where: { id: parentId, orgId } });
        if (!parent) {
          return reply.code(400).send({ message: 'Phong ban cha khong ton tai' });
        }
        if (await wouldCreateCycle(orgId, id, parentId)) {
          return reply
            .code(400)
            .send({ message: 'Khong the chon phong ban con lam phong ban cha' });
        }
      }

      const department = await prisma.department.update({
        where: { id },
        data: { name, description, parentId },
        select: departmentSelect,
      });

      return { department };
    },
  );

  // ===== Xóa phòng ban =====
  app.delete(
    '/departments/:id',
    { preHandler: [authenticate, requireOrg('departments.manage')] },
    async (request, reply) => {
      const { orgId } = orgOf(request);
      const params = idParams.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ message: 'ID khong hop le' });
      }
      const { id } = params.data;

      const department = await prisma.department.findFirst({
        where: { id, orgId },
        select: { id: true, _count: { select: { employees: true, children: true } } },
      });
      if (!department) {
        return reply.code(404).send({ message: 'Khong tim thay phong ban' });
      }

      // Toàn vẹn dữ liệu: còn nhân viên hoặc phòng ban con thì không cho xóa
      if (department._count.employees > 0 || department._count.children > 0) {
        return reply
          .code(409)
          .send({ message: 'Phong ban con nhan vien hoac phong ban con, khong the xoa' });
      }

      await prisma.department.delete({ where: { id } });
      return reply.code(204).send();
    },
  );
}
