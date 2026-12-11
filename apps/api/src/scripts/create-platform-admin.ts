// Tạo (hoặc nâng quyền) tài khoản chủ ứng dụng. Email/mật khẩu lấy từ biến môi trường tạm.
import argon2 from 'argon2';
import { prisma } from '../lib/prisma.js';

const email = (process.env.PA_EMAIL ?? '').trim().toLowerCase();
const password = process.env.PA_PASSWORD ?? '';
if (!email.includes('@') || password.length < 12) {
  console.error('Email hoac mat khau khong hop le (mat khau can >= 12 ky tu).');
  process.exit(1);
}

const passwordHash = await argon2.hash(password);
const user = await prisma.user.upsert({
  where: { email },
  update: { passwordHash, isPlatformAdmin: true, isActive: true },
  create: {
    email,
    passwordHash,
    role: 'EMPLOYEE',
    isActive: true,
    isPlatformAdmin: true,
    emailVerifiedAt: new Date(),
  },
});
console.log('Xong. Tai khoan chu ung dung:', user.email);
await prisma.$disconnect();