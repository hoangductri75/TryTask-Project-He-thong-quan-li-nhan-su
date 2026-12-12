import { prisma } from '../../lib/prisma.js';
import { OWNER_ROLE_NAME, ROLE_TEMPLATES, templateNameForLegacyRole } from './permissions.js';

// Tạo một tổ chức cùng các mẫu vai trò; nếu có ownerUserId thì người đó là Chủ sở hữu
// (và có hồ sơ nhân viên của chính mình trong tổ chức, nếu chưa có hồ sơ ở nơi khác)
export async function createOrgWithTemplates(input: {
  name: string;
  isDefault?: boolean;
  ownerUserId?: string;
  ownerName?: string;
}) {
  return prisma.$transaction(async (tx) => {
    const org = await tx.organization.create({
      data: { name: input.name, isDefault: input.isDefault ?? false },
      select: { id: true, name: true, isDefault: true },
    });

    const roleIds = new Map<string, string>();
    for (const template of ROLE_TEMPLATES) {
      const role = await tx.orgRole.create({
        data: {
          orgId: org.id,
          name: template.name,
          description: template.description,
          permissions: template.permissions,
          isOwner: template.isOwner ?? false,
        },
        select: { id: true },
      });
      roleIds.set(template.name, role.id);
    }

    if (input.ownerUserId) {
      const ownerRoleId = roleIds.get(OWNER_ROLE_NAME);
      if (!ownerRoleId) throw new Error('Thieu mau vai tro chu so huu');
      await tx.membership.create({
        data: { orgId: org.id, userId: input.ownerUserId, roleId: ownerRoleId },
      });

      // Hiện mỗi tài khoản chỉ gắn được một hồ sơ nhân viên: đã có thì bỏ qua
      const owner = await tx.user.findUnique({
        where: { id: input.ownerUserId },
        select: { email: true, employee: { select: { id: true } } },
      });
      if (owner && !owner.employee) {
        await tx.employee.create({
          data: {
            orgId: org.id,
            employeeCode: 'NV0001',
            fullName: input.ownerName?.trim() || owner.email.split('@')[0],
            email: owner.email,
            hireDate: new Date(),
            userId: input.ownerUserId,
          },
        });
      }
    }

    return org;
  });
}

// Đưa người dùng vào tổ chức mặc định nếu đủ điều kiện:
// có hồ sơ nhân viên, hoặc là tài khoản do quản trị tạo (không phải tự đăng ký).
// Tài khoản tự đăng ký chưa có hồ sơ thì chưa thuộc tổ chức nào.
export async function ensureDefaultMembership(userId: string): Promise<void> {
  const org = await prisma.organization.findFirst({
    where: { isDefault: true },
    select: { id: true },
  });
  if (!org) return;

  const existing = await prisma.membership.findUnique({
    where: { orgId_userId: { orgId: org.id, userId } },
    select: { id: true },
  });
  if (existing) return;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, selfRegistered: true, employee: { select: { id: true } } },
  });
  if (!user) return;
  if (user.selfRegistered && !user.employee) return;

  const role = await prisma.orgRole.findUnique({
    where: { orgId_name: { orgId: org.id, name: templateNameForLegacyRole(user.role) } },
    select: { id: true },
  });
  if (!role) return;

  try {
    await prisma.membership.create({ data: { orgId: org.id, userId, roleId: role.id } });
  } catch {
    // Hai yêu cầu cùng lúc: bên kia đã tạo xong, bỏ qua
  }
}