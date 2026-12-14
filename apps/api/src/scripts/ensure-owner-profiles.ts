import { prisma } from '../lib/prisma.js';

// Chủ sở hữu của các tổ chức cũ có thể chưa có hồ sơ nhân viên (nên không chấm công, xin nghỉ, giao việc cho mình được).
// Tạo hồ sơ cho từng người đó; chạy lại nhiều lần vẫn an toàn.
async function main() {
  const owners = await prisma.membership.findMany({
    where: { role: { isOwner: true } },
    select: { orgId: true, userId: true, user: { select: { email: true } } },
  });

  let created = 0;
  for (const o of owners) {
    const has = await prisma.employee.findFirst({ where: { orgId: o.orgId, userId: o.userId }, select: { id: true } });
    if (has) continue;
    const sameEmail = await prisma.employee.findFirst({
      where: { orgId: o.orgId, email: { equals: o.user.email, mode: 'insensitive' } },
      select: { id: true, userId: true },
    });
    if (sameEmail) {
      // Đã có hồ sơ cùng email nhưng chưa gắn tài khoản: gắn vào
      if (!sameEmail.userId) {
        await prisma.employee.update({ where: { id: sameEmail.id }, data: { userId: o.userId } });
        created += 1;
      }
      continue;
    }
    const count = await prisma.employee.count({ where: { orgId: o.orgId } });
    let n = count + 1;
    let code = `NV${String(n).padStart(4, '0')}`;
    while (await prisma.employee.findFirst({ where: { orgId: o.orgId, employeeCode: code }, select: { id: true } })) {
      n += 1;
      code = `NV${String(n).padStart(4, '0')}`;
    }
    await prisma.employee.create({
      data: {
        orgId: o.orgId,
        employeeCode: code,
        fullName: o.user.email.split('@')[0],
        email: o.user.email,
        hireDate: new Date(),
        userId: o.userId,
      },
    });
    created += 1;
  }
  console.log(`Da tao hoac gan ho so cho ${created} chu so huu`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
