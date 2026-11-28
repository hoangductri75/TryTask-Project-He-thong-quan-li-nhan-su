import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import { z } from 'zod';
import { recordAudit } from '../../lib/audit.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { prisma } from '../../lib/prisma.js';
import { formatIssues } from '../../lib/validation.js';
import { authenticate, requireRole } from '../../middlewares/auth.js';

const idParams = z.object({ id: z.string().uuid() });

// ===== Ngày dạng YYYY-MM-DD, phải là ngày có thật =====
const toDate = (s: string) => new Date(`${s}T00:00:00.000Z`);
const toDateOnly = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngay phai co dang YYYY-MM-DD')
  .refine((s) => {
    const d = toDate(s);
    // Ngày không tồn tại (ví dụ 2026-02-31) sẽ bị JavaScript "lăn" sang ngày khác
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
  }, 'Ngay khong ton tai');

// ===== Dữ liệu client gửi lên =====
const employeeBody = z.object({
  employeeCode: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9-]{3,20}$/, 'Ma nhan vien gom 3-20 ky tu chu, so hoac dau gach ngang')
    .transform((s) => s.toUpperCase()),
  fullName: z.string().trim().min(1).max(100),
  email: z
    .string()
    .trim()
    .email()
    .max(254)
    .transform((s) => s.toLowerCase()),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+()\-\s]{8,20}$/, 'So dien thoai khong hop le')
    .nullable()
    .optional(),
  address: z.string().trim().max(300).nullable().optional(),
  dateOfBirth: dateString
    .refine((s) => toDate(s) < new Date(), 'Ngay sinh phai o trong qua khu')
    .nullable()
    .optional(),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']).nullable().optional(),
  hireDate: dateString,
  status: z.enum(['ACTIVE', 'ON_LEAVE', 'RESIGNED']).optional(),
  departmentId: z.string().uuid().nullable().optional(),
  positionId: z.string().uuid().nullable().optional(),
  managerId: z.string().uuid().nullable().optional(),
});

const createSchema = employeeBody;
// Khi sửa: chỉ gửi trường nào cần đổi
const updateSchema = employeeBody.partial();

// ===== Điều kiện lọc trên địa chỉ: /employees?search=...&page=2 =====
const listQuery = z.object({
  search: z.string().trim().max(100).optional(),
  departmentId: z.string().uuid().optional(),
  positionId: z.string().uuid().optional(),
  status: z.enum(['ACTIVE', 'ON_LEAVE', 'RESIGNED']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

// ===== Những cột trả về cho client (không có passwordHash hay dữ liệu tài khoản) =====
export const employeeSelect = {
  id: true,
  employeeCode: true,
  fullName: true,
  email: true,
  phone: true,
  address: true,
  dateOfBirth: true,
  gender: true,
  hireDate: true,
  status: true,
  userId: true,
  createdAt: true,
  updatedAt: true,
  department: { select: { id: true, name: true } },
  position: { select: { id: true, title: true } },
  manager: { select: { id: true, fullName: true } },
} as const;

type EmployeeRow = Prisma.EmployeeGetPayload<{ select: typeof employeeSelect }>;

// Đổi ngày về dạng YYYY-MM-DD, và chỉ cho biết "có tài khoản hay không" thay vì lộ userId
export function serialize({ userId, dateOfBirth, hireDate, ...rest }: EmployeeRow) {
  return {
    ...rest,
    dateOfBirth: toDateOnly(dateOfBirth),
    hireDate: toDateOnly(hireDate),
    hasAccount: userId !== null,
  };
}

// ===== Các hàm kiểm tra dùng chung =====

// Mã nhân viên và email không được trùng với người khác
async function findConflict(
  employeeCode: string | undefined,
  email: string | undefined,
  excludeId?: string,
): Promise<string | null> {
  const or: Prisma.EmployeeWhereInput[] = [];
  if (employeeCode) or.push({ employeeCode });
  if (email) or.push({ email });
  if (or.length === 0) return null;

  const found = await prisma.employee.findFirst({
    where: { OR: or, ...(excludeId ? { NOT: { id: excludeId } } : {}) },
    select: { employeeCode: true, email: true },
  });
  if (!found) return null;
  if (employeeCode && found.employeeCode === employeeCode) return 'Ma nhan vien da ton tai';
  return 'Email da duoc su dung';
}

// Phòng ban, chức vụ, quản lý được chọn phải có thật
async function checkReferences(refs: {
  departmentId?: string | null;
  positionId?: string | null;
  managerId?: string | null;
}): Promise<string | null> {
  if (refs.departmentId) {
    const row = await prisma.department.findUnique({
      where: { id: refs.departmentId },
      select: { id: true },
    });
    if (!row) return 'Phong ban khong ton tai';
  }
  if (refs.positionId) {
    const row = await prisma.position.findUnique({
      where: { id: refs.positionId },
      select: { id: true },
    });
    if (!row) return 'Chuc vu khong ton tai';
  }
  if (refs.managerId) {
    const row = await prisma.employee.findUnique({
      where: { id: refs.managerId },
      select: { id: true },
    });
    if (!row) return 'Nguoi quan ly khong ton tai';
  }
  return null;
}

// Không để A quản lý B mà B lại quản lý A (vòng lặp)
async function managerWouldCreateCycle(employeeId: string, newManagerId: string): Promise<boolean> {
  let currentId: string | null = newManagerId;
  while (currentId) {
    if (currentId === employeeId) return true;
    const row: { managerId: string | null } | null = await prisma.employee.findUnique({
      where: { id: currentId },
      select: { managerId: true },
    });
    currentId = row?.managerId ?? null;
  }
  return false;
}

export async function employeeRoutes(app: FastifyInstance) {
  // Hiện tại chỉ ADMIN và HR được dùng nhóm API này
  const guard = { preHandler: [authenticate, requireRole('ADMIN', 'HR')] };

  // ===== Danh sách: tìm kiếm, lọc, phân trang =====
  app.get('/employees', guard, async (request, reply) => {
    const parsed = listQuery.safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send(formatIssues(parsed.error));
    }
    const { search, departmentId, positionId, status, page, pageSize } = parsed.data;

    // Ghép dần điều kiện lọc: có điều kiện nào thì thêm điều kiện đó
    const where: Prisma.EmployeeWhereInput = {
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: 'insensitive' } },
              { employeeCode: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(departmentId ? { departmentId } : {}),
      ...(positionId ? { positionId } : {}),
      ...(status ? { status } : {}),
    };

    const [total, rows] = await Promise.all([
      prisma.employee.count({ where }),
      prisma.employee.findMany({
        where,
        select: employeeSelect,
        // Thêm id làm tiêu chí phụ để thứ tự ổn định giữa các trang
        orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      items: rows.map(serialize),
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  });

  // ===== Chi tiết một nhân viên =====
  app.get('/employees/:id', guard, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }

    const row = await prisma.employee.findUnique({
      where: { id: params.data.id },
      select: employeeSelect,
    });
    if (!row) {
      return reply.code(404).send({ message: 'Khong tim thay nhan vien' });
    }

    return { employee: serialize(row) };
  });

  // ===== Thêm nhân viên =====
  app.post('/employees', guard, async (request, reply) => {
    const parsed = createSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send(formatIssues(parsed.error));
    }
    const data = parsed.data;

    const conflict = await findConflict(data.employeeCode, data.email);
    if (conflict) {
      return reply.code(409).send({ message: conflict });
    }

    const refError = await checkReferences(data);
    if (refError) {
      return reply.code(400).send({ message: refError });
    }

    const created = await prisma.employee.create({
      data: {
        employeeCode: data.employeeCode,
        fullName: data.fullName,
        email: data.email,
        phone: data.phone ?? null,
        address: data.address ?? null,
        dateOfBirth: data.dateOfBirth ? toDate(data.dateOfBirth) : null,
        gender: data.gender ?? null,
        hireDate: toDate(data.hireDate),
        status: data.status ?? 'ACTIVE',
        departmentId: data.departmentId ?? null,
        positionId: data.positionId ?? null,
        managerId: data.managerId ?? null,
      },
      select: employeeSelect,
    });
        await recordAudit(request, {
      action: 'EMPLOYEE_CREATED',
      entityType: 'Employee',
      entityId: created.id,
      summary: `Thêm nhân viên ${created.employeeCode}`,
    });
    return reply.code(201).send({ employee: serialize(created) });
  });

  // ===== Sửa nhân viên (kể cả đổi trạng thái) =====
  app.patch('/employees/:id', guard, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }
    const parsed = updateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send(formatIssues(parsed.error));
    }

    const { id } = params.data;
    const d = parsed.data;

    const existing = await prisma.employee.findUnique({
      where: { id },
      select: { id: true, userId: true },
    });
    if (!existing) {
      return reply.code(404).send({ message: 'Khong tim thay nhan vien' });
    }

    const conflict = await findConflict(d.employeeCode, d.email, id);
    if (conflict) {
      return reply.code(409).send({ message: conflict });
    }

    const refError = await checkReferences(d);
    if (refError) {
      return reply.code(400).send({ message: refError });
    }

    if (d.managerId) {
      if (d.managerId === id) {
        return reply.code(400).send({ message: 'Nhan vien khong the tu quan ly chinh minh' });
      }
      if (await managerWouldCreateCycle(id, d.managerId)) {
        return reply
          .code(400)
          .send({ message: 'Khong the chon cap duoi (truc tiep hoac gian tiep) lam nguoi quan ly' });
      }
    }

    // undefined = giữ nguyên, null = xóa giá trị, có giá trị = cập nhật
    const data: Prisma.EmployeeUncheckedUpdateInput = {
      employeeCode: d.employeeCode,
      fullName: d.fullName,
      email: d.email,
      phone: d.phone,
      address: d.address,
      dateOfBirth:
        d.dateOfBirth === undefined ? undefined : d.dateOfBirth === null ? null : toDate(d.dateOfBirth),
      gender: d.gender,
      hireDate: d.hireDate === undefined ? undefined : toDate(d.hireDate),
      status: d.status,
      departmentId: d.departmentId,
      positionId: d.positionId,
      managerId: d.managerId,
    };

    // Transaction: các thao tác bên trong cùng thành công hoặc cùng bị hủy
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.employee.update({ where: { id }, data, select: employeeSelect });

      // Nghỉ việc: khóa tài khoản đăng nhập và thu hồi mọi phiên đang mở
      if (d.status === 'RESIGNED' && existing.userId) {
        await tx.user.update({ where: { id: existing.userId }, data: { isActive: false } });
        await tx.refreshToken.updateMany({
          where: { userId: existing.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      return row;
    });
      await recordAudit(request, {
      action: 'EMPLOYEE_UPDATED',
      entityType: 'Employee',
      entityId: id,
      summary: `Sửa hồ sơ ${updated.employeeCode}${d.status ? ` (trạng thái: ${d.status})` : ''}`,
    });
    return { employee: serialize(updated) };
  });
}