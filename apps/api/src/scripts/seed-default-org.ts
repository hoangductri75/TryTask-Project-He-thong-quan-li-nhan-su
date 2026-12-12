import { prisma } from '../lib/prisma.js';
import { OWNER_ROLE_NAME, templateNameForLegacyRole } from '../modules/orgs/permissions.js';
import { createOrgWithTemplates } from '../modules/orgs/provision.js';

async function main() {
  // Tổ chức mặc định chứa toàn bộ dữ liệu của hệ thống hiện tại
  let org = await prisma.organization.findFirst({
    where: { isDefault: true },
    select: { id: true, name: true },
  });
  if (!org) {
    const created = await createOrgWithTemplates({ name: 'TryTask', isDefault: true });
    org = { id: created.id, name: created.name };
    console.log('Da tao to chuc mac dinh:', org.name);
  }

  const roles = await prisma.orgRole.findMany({
    where: { orgId: org.id },
    select: { id: true, name: true },
  });
  const roleByName = new Map(roles.map((r) => [r.name, r.id]));
  const ownerRoleId = roleByName.get(OWNER_ROLE_NAME);
  if (!ownerRoleId) throw new Error('Thieu vai tro chu so huu trong to chuc mac dinh');

  let hasOwner = (await prisma.membership.count({ where: { orgId: org.id, roleId: ownerRoleId } })) > 0;

  const users = await prisma.user.findMany({
    orderBy: { createdAt: 'asc' },
    select: { id: true, role: true, selfRegistered: true, employees: { select: { id: true }, take: 1 } },
  });

  let created = 0;
  for (const user of users) {
    // Tài khoản tự đăng ký mà chưa có hồ sơ: chưa thuộc tổ chức nào
    if (user.selfRegistered && user.employees.length === 0) continue;

    const existing = await prisma.membership.findUnique({
      where: { orgId_userId: { orgId: org.id, userId: user.id } },
      select: { id: true },
    });
    if (existing) continue;

    // Tài khoản ADMIN đầu tiên là Chủ sở hữu (giám đốc)
    let roleId = roleByName.get(templateNameForLegacyRole(user.role));
    if (!hasOwner && user.role === 'ADMIN') {
      roleId = ownerRoleId;
      hasOwner = true;
    }
    if (!roleId) continue;

    await prisma.membership.create({ data: { orgId: org.id, userId: user.id, roleId } });
    created += 1;
  }

  console.log(`Xong. Them ${created} thanh vien vao to chuc "${org.name}".`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());