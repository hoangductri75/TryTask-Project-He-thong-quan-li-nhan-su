import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';

if (env.NODE_ENV === 'production') {
  throw new Error('Khong chay du lieu mau tren moi truong production');
}

const rootDepartments = [
  'Ban Giám đốc',
  'Khối Công nghệ',
  'Phòng Nhân sự',
  'Phòng Kế toán',
  'Phòng Kinh doanh',
];

const childDepartments = [
  { name: 'Phòng Kỹ thuật', parent: 'Khối Công nghệ' },
  { name: 'Phòng Sản phẩm', parent: 'Khối Công nghệ' },
];

const positionTitles = ['Giám đốc', 'Trưởng phòng', 'Nhân viên', 'Thực tập sinh'];

async function main() {
  // upsert: chưa có thì tạo, có rồi thì bỏ qua -> chạy lại nhiều lần vẫn an toàn
  for (const name of rootDepartments) {
    await prisma.department.upsert({ where: { name }, update: {}, create: { name } });
  }

  for (const { name, parent } of childDepartments) {
    const parentDepartment = await prisma.department.findUniqueOrThrow({
      where: { name: parent },
    });
    await prisma.department.upsert({
      where: { name },
      update: {},
      create: { name, parentId: parentDepartment.id },
    });
  }

  for (const title of positionTitles) {
    await prisma.position.upsert({ where: { title }, update: {}, create: { title } });
  }

  const [departments, positions] = await Promise.all([
    prisma.department.count(),
    prisma.position.count(),
  ]);
  console.log(`Xong. Hien co ${departments} phong ban va ${positions} chuc vu.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });