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
        select: { email: true },
      });
      if (owner) {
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
// chỉ khi tài khoản còn gắn với một hồ sơ nhân viên của tổ chức đó.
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
    select: { role: true, selfRegistered: true, employees: { where: { orgId: org.id }, select: { id: true }, take: 1 } },
  });
  if (!user) return;
  // Chỉ tự đưa vào khi tài khoản còn gắn với một hồ sơ nhân viên của tổ chức này;
  // người đã rời tổ chức (hồ sơ đã gỡ liên kết) thì không bị kéo lại
  if (user.employees.length === 0) return;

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