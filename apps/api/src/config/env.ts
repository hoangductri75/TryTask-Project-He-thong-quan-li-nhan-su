import 'dotenv/config';
import { z } from 'zod';

// Khai báo "hình dạng" bắt buộc của các biến môi trường
const envSchema = z.object({
  DATABASE_URL: z.string().min(1, 'Thieu DATABASE_URL'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET phai dai it nhat 32 ky tu'),
  // Không khai báo trong .env thì mặc định là development (máy của bạn)
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  // Địa chỉ trang web (Frontend), dùng để tạo liên kết trong email
  APP_URL: z.string().url().default('http://localhost:5173'),
  // Để trống nếu chưa muốn bật đăng nhập bằng Google
  GOOGLE_CLIENT_ID: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

// Nếu cấu hình sai thì dừng ngay, thay vì chạy với cấu hình thiếu/sai
if (!parsed.success) {
  console.error('Cau hinh .env khong hop le:');
  for (const issue of parsed.error.issues) {
    console.error(`- ${issue.path.join('.')}: ${issue.message}`);
  }
  process.exit(1);
}

export const env = parsed.data;