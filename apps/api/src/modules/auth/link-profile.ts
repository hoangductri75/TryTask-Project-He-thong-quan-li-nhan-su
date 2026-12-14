import { prisma } from '../../lib/prisma.js';
import { templateNameForLegacyRole } from '../orgs/permissions.js';

type LinkableUser = {
  id: string;
  email: string;
  selfRegistered: boolean;
  emailVerifiedAt: Date | null;
};

// Email đáng tin: tài khoản do hệ thống/quản trị tạo, hoặc tài khoản tự đăng ký đã xác minh email
export function isTrustedEmail(user: { selfRegistered: boolean; emailVerifiedAt: Date | null }): boolean {
  return !user.selfRegistered || user.emailVerifiedAt !== null;
}

// Đảm bảo người dùng là thành viên của tổ chức (mặc định vai trò Nhân viên)
export async function ensureMembership(userId: string, orgId: string, roleId?: string): Promise<void> {
  const existing = await prisma.membership.findUnique({
    where: { orgId_userId: { orgId, userId } },
    select: { id: true },
  });
  if (existing) return;

  let finalRoleId = roleId;
  if (!finalRoleId) {
    const role = await prisma.orgRole.findUnique({
      where: { orgId_name: { orgId, name: templateNameForLegacyRole('EMPLOYEE') } },
      select: { id: true },
    });
    finalRoleId = role?.id;
  }
  if (!finalRoleId) return;

  try {
    await prisma.membership.create({ data: { orgId, userId, roleId: finalRoleId } });
  } catch {
    // Hai yêu cầu cùng lúc: bên kia đã tạo xong
  }
}

// Gắn một hồ sơ chưa có tài khoản vào tài khoản đã có sẵn, và đưa người đó vào tổ chức.
// Trả true nếu gắn được. Không gắn nếu người đó đã có hồ sơ khác trong cùng tổ chức.
export async function attachUserToEmployee(
  userId: string,
  employee: { id: string; orgId: string | null },
  roleId?: string,
): Promise<boolean> {
  try {
    // Điều kiện userId: null bảo đảm hai tài khoản không cùng giành một hồ sơ
    const claimed = await prisma.employee.updateMany({
      where: { id: employee.id, userId: null },
      data: { userId },
    });
    if (claimed.count !== 1) return false;
  } catch {
    return false; // đã có hồ sơ khác của người này trong tổ chức (ràng buộc duy nhất)
  }
  if (employee.orgId) await ensureMembership(userId, employee.orgId, roleId);
  return true;
}

// Khi đăng nhập hoặc đăng ký: gắn tài khoản vào MỌI hồ sơ nhân viên chưa có tài khoản có CÙNG email
// (ở bất kỳ tổ chức nào), và thêm người đó vào các tổ chức đó với vai trò Nhân viên.
// Trả true nếu vừa liên kết được ít nhất một hồ sơ.
export async function tryLinkProfileByEmail(user: LinkableUser): Promise<boolean> {
  if (!isTrustedEmail(user)) return false;

  const candidates = await prisma.employee.findMany({
    where: {
      email: { equals: user.email, mode: 'insensitive' },
      userId: null,
      status: { not: 'RESIGNED' },
    },
    select: { id: true, orgId: true },
  });

  let linked = false;
  for (const candidate of candidates) {
    if (await attachUserToEmployee(user.id, candidate)) linked = true;
  }
  return linked;
}
