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

// Dùng để ghép ra tên nhân viên mẫu
const lastNames = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Vũ', 'Đặng', 'Bùi'];
const middleNames = ['Văn', 'Thị', 'Minh', 'Quốc', 'Ngọc', 'Thanh'];
const firstNames = [
  'An', 'Bình', 'Châu', 'Dũng', 'Hà', 'Hạnh', 'Hùng', 'Lan',
  'Linh', 'Nam', 'Phúc', 'Quang', 'Sơn', 'Trang', 'Tuấn',
];

async function main() {
  const org = await prisma.organization.findFirstOrThrow({ where: { isDefault: true } });
  // upsert: chưa có thì tạo, có rồi thì bỏ qua -> chạy lại nhiều lần vẫn an toàn
  for (const name of rootDepartments) {
    await prisma.department.upsert({ where: { orgId_name: { orgId: org.id, name } }, update: {}, create: { name, orgId: org.id } });
  }

  for (const { name, parent } of childDepartments) {
    const parentDepartment = await prisma.department.findUniqueOrThrow({
      where: { orgId_name: { orgId: org.id, name: parent } },
    });
    await prisma.department.upsert({
      where: { orgId_name: { orgId: org.id, name } },
      update: {},
      create: { name, orgId: org.id, parentId: parentDepartment.id },
    });
  }

  for (const title of positionTitles) {
    await prisma.position.upsert({ where: { orgId_title: { orgId: org.id, title } }, update: {}, create: { title, orgId: org.id } });
  }

  // ===== 30 nhân viên mẫu: NV0001 đến NV0030 =====
  const departments = await prisma.department.findMany({ where: { orgId: org.id }, orderBy: { name: 'asc' } });
  const positions = await prisma.position.findMany({ where: { orgId: org.id }, orderBy: { title: 'asc' } });

  for (let i = 1; i <= 30; i++) {
    const code = `NV${String(i).padStart(4, '0')}`;
    const month = String((i % 12) + 1).padStart(2, '0');
    const day = String((i % 27) + 1).padStart(2, '0');

    await prisma.employee.upsert({
      where: { orgId_employeeCode: { orgId: org.id, employeeCode: code } },
      update: {},
      create: {
        employeeCode: code,
        fullName: `${lastNames[i % lastNames.length]} ${middleNames[i % middleNames.length]} ${firstNames[i % firstNames.length]}`,
        email: `nv${String(i).padStart(4, '0')}@demo.local`,
        phone: `09${10000000 + i * 137}`,
        gender: i % 2 === 0 ? 'FEMALE' : 'MALE',
        hireDate: new Date(`202${(i % 5) + 1}-${month}-${day}T00:00:00.000Z`),
        status: i % 10 === 0 ? 'ON_LEAVE' : i % 17 === 0 ? 'RESIGNED' : 'ACTIVE',
        departmentId: departments[i % departments.length]?.id ?? null,
        positionId: positions[i % positions.length]?.id ?? null,
      },
    });
  }

  const [departmentCount, positionCount, employeeCount] = await Promise.all([
    prisma.department.count(),
    prisma.position.count(),
    prisma.employee.count(),
  ]);
  console.log(
    `Xong. Hien co ${departmentCount} phong ban, ${positionCount} chuc vu, ${employeeCount} nhan vien.`,
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });