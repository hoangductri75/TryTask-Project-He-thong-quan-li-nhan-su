import { prisma } from '../lib/prisma.js';

async function main() {
  const org = await prisma.organization.findFirst({ where: { isDefault: true }, select: { id: true } });
  if (!org) throw new Error('Khong co to chuc mac dinh');
  const r = await prisma.payrollPeriod.updateMany({ where: { orgId: null }, data: { orgId: org.id } });
  console.log(`Da gan ${r.count} ky luong cho to chuc mac dinh`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });