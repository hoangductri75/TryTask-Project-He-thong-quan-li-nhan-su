import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import '@fastify/jwt';
import '@fastify/multipart';
import { z } from 'zod';
import { recordAudit } from '../../lib/audit.js';
import { prisma } from '../../lib/prisma.js';
import { encryptText, maskNationalId } from '../../lib/secret-box.js';
import { formatIssues } from '../../lib/validation.js';
import { authenticate } from '../../middlewares/auth.js';
import { UPLOAD_ROOT, sniffMime } from '../billing/support-files.js';
import { employeeSelect, serialize } from '../employees/employees.routes.js';
import { orgOf, requireOrg } from '../orgs/access.js';

const PROFILE_DIR = path.join(UPLOAD_ROOT, 'profile');
const IMAGE_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};
const MAX_IMAGE = 8 * 1024 * 1024;

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngay phai co dang YYYY-MM-DD')
  .refine((s) => {
    const d = new Date(`${s}T00:00:00.000Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s) && d.getTime() < Date.now();
  }, 'Ngay sinh khong hop le');

// Thông tin cá nhân mà chính nhân viên được tự sửa (không gồm mã, phòng ban, chức vụ, lương)
const profileSchema = z.object({
  fullName: z.string().trim().min(1).max(100).optional(),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+()\-\s]{8,20}$/, 'So dien thoai khong hop le')
    .nullable()
    .optional(),
  address: z.string().trim().max(300).nullable().optional(),
  dateOfBirth: dateString.nullable().optional(),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']).nullable().optional(),
  // CCCD 12 số (hoặc CMND cũ 9 số)
  nationalId: z
    .string()
    .trim()
    .regex(/^(\d{9}|\d{12})$/, 'CCCD phai gom 12 chu so (hoac CMND 9 so)')
    .nullable()
    .optional(),
});

// Hồ sơ của tôi trong tổ chức hiện tại. Chủ sở hữu chưa có hồ sơ thì tạo tự động.
async function findOrCreateMine(request: FastifyRequest) {
  const access = orgOf(request);
  const userId = request.user.sub;
  const found = await prisma.employee.findFirst({
    where: { userId, orgId: access.orgId },
    select: employeeSelect,
  });
  if (found || !access.isOwner) return found;

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
  if (!user) return null;
  const count = await prisma.employee.count({ where: { orgId: access.orgId } });
  let code = `NV${String(count + 1).padStart(4, '0')}`;
  for (let i = 0; i < 20; i += 1) {
    const taken = await prisma.employee.findFirst({
      where: { orgId: access.orgId, OR: [{ employeeCode: code }, { email: user.email }] },
      select: { id: true, email: true },
    });
    if (!taken) break;
    if (taken.email === user.email) return null; // email đã dùng cho hồ sơ khác: không tự tạo
    code = `NV${String(count + 2 + i).padStart(4, '0')}`;
  }
  try {
    return await prisma.employee.create({
      data: {
        orgId: access.orgId,
        employeeCode: code,
        fullName: user.email.split('@')[0],
        email: user.email,
        hireDate: new Date(),
        userId,
      },
      select: employeeSelect,
    });
  } catch {
    return prisma.employee.findFirst({ where: { userId, orgId: access.orgId }, select: employeeSelect });
  }
}

async function receiveImage(request: FastifyRequest, reply: FastifyReply, kind: 'avatar' | 'cover') {
  let data;
  try {
    data = await request.file();
  } catch {
    return reply.code(400).send({ message: 'Du lieu tai len khong hop le' });
  }
  if (!data) return reply.code(400).send({ message: 'Thieu tep anh' });
  let buffer: Buffer;
  try {
    buffer = await data.toBuffer();
  } catch {
    return reply.code(413).send({ message: 'Anh qua lon (toi da 8MB)' });
  }
  if (data.file.truncated || buffer.length > MAX_IMAGE) {
    return reply.code(413).send({ message: 'Anh qua lon (toi da 8MB)' });
  }
  const mime = sniffMime(buffer);
  const ext = mime ? IMAGE_EXT[mime] : undefined;
  if (!ext) return reply.code(400).send({ message: 'Chi nhan anh JPG, PNG, WEBP hoac GIF' });

  const stored = `${randomUUID()}.${ext}`;
  await mkdir(PROFILE_DIR, { recursive: true });
  await writeFile(path.join(PROFILE_DIR, stored), buffer);

  const before = await prisma.user.findUnique({
    where: { id: request.user.sub },
    select: { avatarPath: true, coverPath: true },
  });
  await prisma.user.update({
    where: { id: request.user.sub },
    data: kind === 'avatar' ? { avatarPath: stored } : { coverPath: stored },
  });
  const old = kind === 'avatar' ? before?.avatarPath : before?.coverPath;
  if (old) await unlink(path.join(PROFILE_DIR, path.basename(old))).catch(() => undefined);
  return reply.send({ url: `/public/profile/${stored}` });
}

export async function meRoutes(app: FastifyInstance) {
  const auth = { preHandler: [authenticate, requireOrg()] };

  app.get('/me/employee', auth, async (request, reply) => {
    const row = await findOrCreateMine(request);
    if (!row) {
      return reply.code(404).send({ message: 'Tai khoan chua lien ket ho so nhan vien' });
    }
    return { employee: serialize(row) };
  });

  // Tự cập nhật thông tin cá nhân (mọi cấp, kể cả chủ sở hữu)
  app.patch('/me/profile', auth, async (request, reply) => {
    const parsed = profileSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send(formatIssues(parsed.error));
    const d = parsed.data;

    const mine = await findOrCreateMine(request);
    if (!mine) return reply.code(404).send({ message: 'Tai khoan chua lien ket ho so nhan vien' });

    const row = await prisma.employee.update({
      where: { id: mine.id },
      data: {
        fullName: d.fullName,
        phone: d.phone === undefined ? undefined : d.phone && d.phone.length > 0 ? d.phone : null,
        address: d.address === undefined ? undefined : d.address && d.address.length > 0 ? d.address : null,
        dateOfBirth: d.dateOfBirth === undefined ? undefined : d.dateOfBirth ? new Date(`${d.dateOfBirth}T00:00:00.000Z`) : null,
        gender: d.gender,
        ...(d.nationalId === undefined
          ? {}
          : d.nationalId === null || d.nationalId === ''
            ? { nationalIdEnc: null, nationalIdLast3: null }
            : { nationalIdEnc: encryptText(d.nationalId), nationalIdLast3: d.nationalId.slice(-3) }),
      },
      select: employeeSelect,
    });
    await recordAudit(request, {
      action: 'PROFILE_UPDATED',
      entityType: 'Employee',
      entityId: row.id,
      summary: 'Tự cập nhật thông tin cá nhân',
    });
    return { employee: serialize(row) };
  });

  app.post('/me/avatar', { preHandler: [authenticate] }, (request, reply) => receiveImage(request, reply, 'avatar'));
  app.post('/me/cover', { preHandler: [authenticate] }, (request, reply) => receiveImage(request, reply, 'cover'));

  // Xem hồ sơ liên hệ của một đồng nghiệp trong cùng tổ chức
  app.get('/people/:id', auth, async (request, reply) => {
    const params = z.object({ id: z.string().uuid() }).safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID khong hop le' });
    const row = await prisma.employee.findFirst({
      where: { OR: [{ id: params.data.id }, { userId: params.data.id }], orgId: orgOf(request).orgId },
      select: {
        id: true,
        employeeCode: true,
        fullName: true,
        email: true,
        phone: true,
        status: true,
        department: { select: { name: true } },
        position: { select: { title: true } },
        manager: { select: { id: true, fullName: true } },
        nationalIdLast3: true,
        userId: true,
        user: { select: { avatarPath: true, coverPath: true } },
      },
    });
    if (!row) return reply.code(404).send({ message: 'Khong tim thay nhan vien' });
    const { user, nationalIdLast3, ...rest } = row;
    return {
      person: {
        ...rest,
        nationalIdMasked: maskNationalId(nationalIdLast3),
        avatarUrl: user?.avatarPath ? `/public/profile/${user.avatarPath}` : null,
        coverUrl: user?.coverPath ? `/public/profile/${user.coverPath}` : null,
      },
    };
  });

  // Ảnh đại diện và ảnh bìa: tên tệp là UUID không đoán được, dùng được trong thẻ <img>
  app.get('/public/profile/:file', async (request, reply) => {
    const { file } = request.params as { file: string };
    const name = path.basename(file);
    if (!/^[0-9a-f-]{36}\.(jpg|png|webp|gif)$/.test(name)) return reply.code(404).send();
    const full = path.join(PROFILE_DIR, name);
    try {
      await stat(full);
    } catch {
      return reply.code(404).send();
    }
    const ext = name.split('.').pop() ?? 'jpg';
    reply.header('Cache-Control', 'public, max-age=86400');
    reply.header('Content-Type', ext === 'jpg' ? 'image/jpeg' : `image/${ext}`);
    reply.header('X-Content-Type-Options', 'nosniff');
    return reply.send(createReadStream(full));
  });
}
