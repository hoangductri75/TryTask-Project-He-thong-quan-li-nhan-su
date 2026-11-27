import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { formatIssues } from '../../lib/validation.js';
import { authenticate, requireRole } from '../../middlewares/auth.js';

const idParams = z.object({ id: z.string().uuid() });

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
async function wouldCreateCycle(departmentId: string, newParentId: string): Promise<boolean> {
  let currentId: string | null = newParentId;
  while (currentId) {
    if (currentId === departmentId) return true;
    const parent: { parentId: string | null } | null = await prisma.department.findUnique({
      where: { id: currentId },
      select: { parentId: true },
    });
    currentId = parent?.parentId ?? null;
  }
  return false;
}

export async function departmentRoutes(app: FastifyInstance) {
  // ===== Danh sách phòng ban (mọi người đã đăng nhập) =====
  app.get('/departments', { preHandler: authenticate }, async () => {
    const rows = await prisma.department.findMany({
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

  // ===== Tạo phòng ban (ADMIN, HR) =====
  app.post(
    '/departments',
    { preHandler: [authenticate, requireRole('ADMIN', 'HR')] },
    async (request, reply) => {
      const parsed = createSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send(formatIssues(parsed.error));
      }
      const { name, description, parentId } = parsed.data;

      const duplicate = await prisma.department.findUnique({ where: { name } });
      if (duplicate) {
        return reply.code(409).send({ message: 'Ten phong ban da ton tai' });
      }

      if (parentId) {
        const parent = await prisma.department.findUnique({ where: { id: parentId } });
        if (!parent) {
          return reply.code(400).send({ message: 'Phong ban cha khong ton tai' });
        }
      }

      const department = await prisma.department.create({
        data: { name, description: description ?? null, parentId: parentId ?? null },
        select: departmentSelect,
      });

      return reply.code(201).send({ department });
    },
  );

  // ===== Sửa phòng ban (ADMIN, HR) =====
  app.patch(
    '/departments/:id',
    { preHandler: [authenticate, requireRole('ADMIN', 'HR')] },
    async (request, reply) => {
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

      const existing = await prisma.department.findUnique({ where: { id } });
      if (!existing) {
        return reply.code(404).send({ message: 'Khong tim thay phong ban' });
      }

      if (name !== undefined && name !== existing.name) {
        const duplicate = await prisma.department.findUnique({ where: { name } });
        if (duplicate) {
          return reply.code(409).send({ message: 'Ten phong ban da ton tai' });
        }
      }

      if (parentId) {
        if (parentId === id) {
          return reply.code(400).send({ message: 'Phong ban khong the la cha cua chinh no' });
        }
        const parent = await prisma.department.findUnique({ where: { id: parentId } });
        if (!parent) {
          return reply.code(400).send({ message: 'Phong ban cha khong ton tai' });
        }
        if (await wouldCreateCycle(id, parentId)) {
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

  // ===== Xóa phòng ban (ADMIN, HR) =====
  app.delete(
    '/departments/:id',
    { preHandler: [authenticate, requireRole('ADMIN', 'HR')] },
    async (request, reply) => {
      const params = idParams.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ message: 'ID khong hop le' });
      }
      const { id } = params.data;

      const department = await prisma.department.findUnique({
        where: { id },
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