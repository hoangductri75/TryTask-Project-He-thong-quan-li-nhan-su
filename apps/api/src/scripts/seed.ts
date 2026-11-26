import 'dotenv/config';
import argon2 from 'argon2';
import { prisma } from '../lib/prisma.js';

async function main() {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;

  if (!email || !password) {
    throw new Error('Thieu ADMIN_EMAIL hoac ADMIN_PASSWORD trong .env');
  }
  if (password.length < 12) {
    throw new Error('ADMIN_PASSWORD phai co it nhat 12 ky tu');
  }

  // Băm mật khẩu: kết quả là chuỗi dài, KHÔNG thể suy ngược ra mật khẩu
  const passwordHash = await argon2.hash(password);

  // upsert = "nếu chưa có thì tạo, có rồi thì không làm gì" -> chạy lại nhiều lần vẫn an toàn
  const admin = await prisma.user.upsert({
    where: { email },
    update: {},
    create: { email, passwordHash, role: 'ADMIN' },
  });

  console.log(`Da tao/tim thay admin: ${admin.email} (vai tro: ${admin.role})`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });