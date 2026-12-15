import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import { z } from 'zod';
import { recordAudit } from '../../lib/audit.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { prisma } from '../../lib/prisma.js';
import { maskNationalId } from '../../lib/secret-box.js';
import { formatIssues } from '../../lib/validation.js';
import { authenticate } from '../../middlewares/auth.js';
import { attachUserToEmployee, isTrustedEmail } from '../auth/link-profile.js';
import { orgOf, requireOrg } from '../orgs/access.js';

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
  nationalIdLast3: true,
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
  user: { select: { avatarPath: true, coverPath: true } },
} as const;

type EmployeeRow = Prisma.EmployeeGetPayload<{ select: typeof employeeSelect }>;

// Đổi ngày về dạng YYYY-MM-DD, và chỉ cho biết "có tài khoản hay không" thay vì lộ userId
export function serialize({ userId, dateOfBirth, hireDate, user, nationalIdLast3, ...rest }: EmployeeRow) {
  return {
    ...rest,
    nationalIdMasked: maskNationalId(nationalIdLast3),
    avatarUrl: user?.avatarPath ? `/public/profile/${user.avatarPath}` : null,
    coverUrl: user?.coverPath ? `/public/profile/${user.coverPath}` : null,
    dateOfBirth: toDateOnly(dateOfBirth),
    hireDate: toDateOnly(hireDate),
    hasAccount: userId !== null,
  };
}

// ===== Các hàm kiểm tra dùng chung (luôn trong phạm vi MỘT tổ chức) =====

// Mã nhân viên và email không được trùng với người khác TRONG CÙNG tổ chức
async function findConflict(
  orgId: string,
  employeeCode: string | undefined,
  email: string | undefined,
  excludeId?: string,
): Promise<string | null> {
  const or: Prisma.EmployeeWhereInput[] = [];
  if (employeeCode) or.push({ employeeCode });
  if (email) or.push({ email });
  if (or.length === 0) return null;

  const found = await prisma.employee.findFirst({
    where: { orgId, OR: or, ...(excludeId ? { NOT: { id: excludeId } } : {}) },
    select: { employeeCode: true, email: true },
  });
  if (!found) return null;
  if (employeeCode && found.employeeCode === employeeCode) return 'Ma nhan vien da ton tai';
  return 'Email da duoc su dung';
}

// Phòng ban, chức vụ, quản lý được chọn phải có thật và thuộc cùng tổ chức
async function checkReferences(
  orgId: string,
  refs: {
    departmentId?: string | null;
    positionId?: string | null;
    managerId?: string | null;
  },
): Promise<string | null> {
  if (refs.departmentId) {
    const row = await prisma.department.findFirst({
      where: { id: refs.departmentId, orgId },
      select: { id: true },
    });
    if (!row) return 'Phong ban khong ton tai';
  }
  if (refs.positionId) {
    const row = await prisma.position.findFirst({
      where: { id: refs.positionId, orgId },
      select: { id: true },
    });
    if (!row) return 'Chuc vu khong ton tai';
  }
  if (refs.managerId) {
    const row = await prisma.employee.findFirst({
      where: { id: refs.managerId, orgId },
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

// Đã đạt số nhân viên tối đa của gói chưa? (tổ chức demo mặc định không giới hạn)
async function quotaError(orgId: string): Promise<string | null> {
  const org = await prisma.organization.findUnique({
    where: { id: orgId },
    select: { isDefault: true, maxEmployees: true },
  });
  if (!org || org.isDefault) return null;
  const active = await prisma.employee.count({ where: { orgId, status: { not: 'RESIGNED' } } });
  if (active >= org.maxEmployees) {
    return `Da dat gioi han ${org.maxEmployees} nhan vien cua goi. Vui long nang cap goi de them nhan vien.`;
  }
  return null;
}

export async function employeeRoutes(app: FastifyInstance) {
  // Xem: cần quyền xem tất cả hoặc quản lý nhân viên. Sửa/thêm: cần quyền quản lý nhân viên.
  const readGuard = {
    preHandler: [authenticate, requireOrg('employees.view_all', 'employees.manage')],
  };
  const writeGuard = { preHandler: [authenticate, requireOrg('employees.manage')] };

  // ===== Danh sách: tìm kiếm, lọc, phân trang =====
  app.get('/employees', readGuard, async (request, reply) => {
    const { orgId } = orgOf(request);
    const parsed = listQuery.safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send(formatIssues(parsed.error));
    }
    const { search, departmentId, positionId, status, page, pageSize } = parsed.data;

    const where: Prisma.EmployeeWhereInput = {
      orgId,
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
  app.get('/employees/:id', readGuard, async (request, reply) => {
    const { orgId } = orgOf(request);
    const params = idParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }

    const row = await prisma.employee.findFirst({
      where: { id: params.data.id, orgId },
      select: employeeSelect,
    });
    if (!row) {
      return reply.code(404).send({ message: 'Khong tim thay nhan vien' });
    }

    return { employee: serialize(row) };
  });

  // ===== Thêm nhân viên =====
  app.post('/employees', writeGuard, async (request, reply) => {
    const { orgId } = orgOf(request);
    const parsed = createSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send(formatIssues(parsed.error));
    }
    const data = parsed.data;

    const quota = await quotaError(orgId);
    if (quota) {
      return reply.code(403).send({ message: quota, code: 'EMPLOYEE_LIMIT' });
    }

    const conflict = await findConflict(orgId, data.employeeCode, data.email);
    if (conflict) {
      return reply.code(409).send({ message: conflict });
    }

    const refError = await checkReferences(orgId, data);
    if (refError) {
      return reply.code(400).send({ message: refError });
    }

    const created = await prisma.employee.create({
      data: {
        orgId,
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
    // Email này đã có tài khoản TryTask sẵn: tự liên kết để người đó vào được tổ chức, không cần cấp tài khoản mới
    let linkedAccount = false;
    const existingUser = await prisma.user.findFirst({
      where: { email: { equals: data.email, mode: 'insensitive' }, isActive: true },
      select: { id: true, selfRegistered: true, emailVerifiedAt: true },
    });
    if (existingUser && isTrustedEmail(existingUser)) {
      linkedAccount = await attachUserToEmployee(existingUser.id, { id: created.id, orgId });
    }
    const finalRow = linkedAccount
      ? await prisma.employee.findFirst({ where: { id: created.id }, select: employeeSelect })
      : created;

    await recordAudit(request, {
      action: 'EMPLOYEE_CREATED',
      entityType: 'Employee',
      entityId: created.id,
      summary: `Thêm nhân viên ${created.employeeCode}${linkedAccount ? ' (đã liên kết tài khoản có sẵn)' : ''}`,
    });
    return reply.code(201).send({ employee: serialize(finalRow ?? created), linkedAccount });
  });

  // ===== Sửa nhân viên (kể cả đổi trạng thái) =====
  // ===== Xóa nhân viên (chỉ khi chưa có dữ liệu liên quan; ngược lại nên chuyển sang "Đã nghỉ việc") =====
  app.delete('/employees/:id', writeGuard, async (request, reply) => {
    const { orgId } = orgOf(request);
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID khong hop le' });
    const { id } = params.data;
    // force=true: xóa vĩnh viễn kèm toàn bộ dữ liệu liên quan (chỉ cho hồ sơ đã nghỉ việc)
    const force = (request.query as { force?: string }).force === 'true';

    const emp = await prisma.employee.findFirst({
      where: { id, orgId },
      select: { id: true, userId: true, fullName: true, employeeCode: true, status: true },
    });
    if (!emp) return reply.code(404).send({ message: 'Khong tim thay nhan vien' });
    if (emp.userId === request.user.sub) {
      return reply.code(409).send({ message: 'Bạn không thể tự xóa hồ sơ của chính mình.' });
    }

    if (emp.userId) {
      const owner = await prisma.membership.findFirst({
        where: { orgId, userId: emp.userId, role: { isOwner: true } },
        select: { id: true },
      });
      if (owner) return reply.code(409).send({ message: 'Không thể xóa hồ sơ của chủ sở hữu tổ chức.' });
    }

    const [attendance, leaves, tasks, payslips, reports] = await Promise.all([
      prisma.attendanceRecord.count({ where: { employeeId: id } }),
      prisma.leaveRequest.count({ where: { employeeId: id } }),
      prisma.task.count({ where: { assigneeId: id } }),
      prisma.payslip.count({ where: { employeeId: id } }),
      prisma.employee.count({ where: { managerId: id } }),
    ]);
    if (reports > 0) {
      return reply.code(409).send({ message: 'Nhân viên này đang quản lý người khác. Hãy đổi quản lý của họ trước khi xóa.' });
    }
    if (force && emp.status !== 'RESIGNED') {
      return reply.code(409).send({ message: 'Chỉ xóa vĩnh viễn được hồ sơ đã nghỉ việc. Hãy đổi trạng thái sang "Đã nghỉ việc" trước.' });
    }
    if (!force && attendance + leaves + tasks + payslips > 0) {
      return reply.code(409).send({
        message: 'Nhân viên đã có dữ liệu chấm công, nghỉ phép, công việc hoặc lương. Hãy đổi trạng thái sang "Đã nghỉ việc" để giữ lịch sử.',
      });
    }

    try {
      await prisma.$transaction([
        ...(force
          ? [
              prisma.attendanceRecord.deleteMany({ where: { employeeId: id } }),
              prisma.leaveRequest.deleteMany({ where: { employeeId: id } }),
              // Phiếu lương được GIỮ LẠI để không đổi sổ sách: CSDL tự bỏ liên kết (employeeId = null), tên và mã nhân viên vẫn nằm trong phiếu
              prisma.task.updateMany({ where: { assigneeId: id }, data: { assigneeId: null } }), // giữ lại công việc, bỏ người nhận
            ]
          : []),
        prisma.salaryProfile.deleteMany({ where: { employeeId: id } }),
        // Thu hồi quyền truy cập tổ chức này (tài khoản đăng nhập vẫn giữ nguyên)
        ...(emp.userId ? [prisma.membership.deleteMany({ where: { orgId, userId: emp.userId } })] : []),
        prisma.employee.delete({ where: { id } }),
      ]);
    } catch {
      return reply.code(409).send({ message: 'Không xóa được vì nhân viên còn dữ liệu liên quan. Hãy đổi trạng thái sang "Đã nghỉ việc".' });
    }

    await recordAudit(request, {
      action: 'EMPLOYEE_DELETED',
      entityType: 'Employee',
      entityId: id,
      summary: `${force ? 'Xóa vĩnh viễn' : 'Xóa'} nhân viên ${emp.employeeCode} - ${emp.fullName}`,
    });
    return reply.code(204).send();
  });

  app.patch('/employees/:id', writeGuard, async (request, reply) => {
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
    const d = parsed.data;

    const existing = await prisma.employee.findFirst({
      where: { id, orgId },
      select: { id: true, userId: true, status: true },
    });
    if (!existing) {
      return reply.code(404).send({ message: 'Khong tim thay nhan vien' });
    }

    // Đưa người đã nghỉ trở lại làm việc cũng tính vào giới hạn của gói
    if (existing.status === 'RESIGNED' && d.status && d.status !== 'RESIGNED') {
      const quota = await quotaError(orgId);
      if (quota) {
        return reply.code(403).send({ message: quota, code: 'EMPLOYEE_LIMIT' });
      }
    }

    const conflict = await findConflict(orgId, d.employeeCode, d.email, id);
    if (conflict) {
      return reply.code(409).send({ message: conflict });
    }

    const refError = await checkReferences(orgId, d);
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

    const orgInfo = await prisma.organization.findUnique({
      where: { id: orgId },
      select: { isDefault: true },
    });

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

    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.employee.update({ where: { id }, data, select: employeeSelect });

      // Nghỉ việc: thu hồi quyền vào tổ chức này
      if (d.status === 'RESIGNED' && existing.userId) {
        let deactivate = !!orgInfo?.isDefault; // tổ chức mặc định: giữ cách cũ (khóa tài khoản)
        if (!orgInfo?.isDefault) {
          // Tổ chức thường: chỉ gỡ khỏi tổ chức này (trừ chủ sở hữu); khóa tài khoản nếu không còn tổ chức nào
          await tx.membership.deleteMany({
            where: { orgId, userId: existing.userId, role: { isOwner: false } },
          });
          const remaining = await tx.membership.count({ where: { userId: existing.userId } });
          deactivate = remaining === 0;
        }
        if (deactivate) {
          await tx.user.update({ where: { id: existing.userId }, data: { isActive: false } });
          await tx.refreshToken.updateMany({
            where: { userId: existing.userId, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }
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