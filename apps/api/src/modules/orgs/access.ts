import type { FastifyReply, FastifyRequest } from 'fastify';
import '@fastify/jwt';
import { prisma } from '../../lib/prisma.js';
import { PERMISSION_KEYS, isPermissionKey } from './permissions.js';
import type { PermissionKey } from './permissions.js';
import { ensureDefaultMembership } from './provision.js';

export type OrgAccess = {
  orgId: string;
  roleId: string;
  roleName: string;
  isOwner: boolean;
  permissions: Set<PermissionKey>;
};

type RoleRow = { id: string; name: string; isOwner: boolean; permissions: string[] };

// Chủ sở hữu luôn có mọi quyền (kể cả quyền thêm vào sau này)
export function buildAccess(orgId: string, role: RoleRow): OrgAccess {
  const permissions = new Set<PermissionKey>(
    role.isOwner ? PERMISSION_KEYS : role.permissions.filter(isPermissionKey),
  );
  return { orgId, roleId: role.id, roleName: role.name, isOwner: role.isOwner, permissions };
}

// Quyền của người dùng trong một tổ chức; null nếu không phải thành viên
export async function loadAccess(userId: string, orgId: string): Promise<OrgAccess | null> {
  const membership = await prisma.membership.findUnique({
    where: { orgId_userId: { orgId, userId } },
    select: { role: { select: { id: true, name: true, isOwner: true, permissions: true } } },
  });
  return membership ? buildAccess(orgId, membership.role) : null;
}

let defaultOrgId: string | null = null;

// Quyền trong tổ chức mặc định (các module cũ là của một công ty duy nhất nằm trong tổ chức này)
export async function loadDefaultAccess(userId: string): Promise<OrgAccess | null> {
  await ensureDefaultMembership(userId);

  if (!defaultOrgId) {
    const org = await prisma.organization.findFirst({
      where: { isDefault: true },
      select: { id: true },
    });
    if (!org) return null;
    defaultOrgId = org.id;
  }
  return loadAccess(userId, defaultOrgId);
}

// Người gọi có TẤT CẢ các quyền này không? (dùng chống leo thang đặc quyền)
export function covers(access: OrgAccess, permissions: readonly string[]): boolean {
  return permissions.filter(isPermissionKey).every((p) => access.permissions.has(p));
}

// Bộ lọc cho các route của module cũ: cần ÍT NHẤT MỘT trong các quyền, xét trong tổ chức mặc định.
// Dùng sau "authenticate": preHandler: [authenticate, requirePermission('payroll.view')]
export function requirePermission(...permissions: PermissionKey[]) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const access = await loadDefaultAccess(request.user.sub);
    if (!access || !permissions.some((p) => access.permissions.has(p))) {
      return reply.code(403).send({ message: 'Ban khong co quyen thuc hien thao tac nay' });
    }
  };
}

// Dùng trong route theo tổ chức: kiểm tra là thành viên và (nếu có) đủ ÍT NHẤT MỘT quyền.
// Không phải thành viên: 404 (không lộ tổ chức có tồn tại). Nếu không hợp lệ, hàm đã trả lời và trả null.
export async function requireOrgAccess(
  request: FastifyRequest,
  reply: FastifyReply,
  orgId: string,
  ...permissions: PermissionKey[]
): Promise<OrgAccess | null> {
  const access = await loadAccess(request.user.sub, orgId);
  if (!access) {
    reply.code(404).send({ message: 'Khong tim thay to chuc' });
    return null;
  }
  if (permissions.length > 0 && !permissions.some((p) => access.permissions.has(p))) {
    reply.code(403).send({ message: 'Ban khong co quyen thuc hien thao tac nay' });
    return null;
  }
  return access;
}