import { prisma } from '../lib/prisma.js';

async function main() {
  const org = await prisma.organization.findFirst({ where: { isDefault: true }, select: { id: true } });
  if (!org) throw new Error('Khong co to chuc mac dinh');
  const tasks = await prisma.task.updateMany({ where: { orgId: null }, data: { orgId: org.id } });
  const logs = await prisma.auditLog.updateMany({ where: { orgId: null }, data: { orgId: org.id } });
  const notes = await prisma.notification.updateMany({ where: { orgId: null }, data: { orgId: org.id } });
  console.log(`Da gan: ${tasks.count} cong viec, ${logs.count} nhat ky, ${notes.count} thong bao`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });