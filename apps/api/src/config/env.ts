import 'dotenv/config';
import { z } from 'zod';

// Khai báo "hình dạng" bắt buộc của các biến môi trường
const envSchema = z.object({
  DATABASE_URL: z.string().min(1, 'Thieu DATABASE_URL'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET phai dai it nhat 32 ky tu'),
  // Không khai báo trong .env thì mặc định là development (máy của bạn)
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  // Địa chỉ trang web (Frontend): dùng cho liên kết trong email và cho CORS
  APP_URL: z.string().url().default('http://localhost:5173'),
  // Để trống nếu chưa muốn bật đăng nhập bằng Google
  GOOGLE_CLIENT_ID: z.string().optional(),
  // Gửi email thật qua SMTP. Để trống thì: phát triển -> in thư ra terminal; môi trường thật -> từ chối gửi
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  MAIL_FROM: z.string().optional(),
  // Trợ lý AI cho câu hỏi tự do (Gemini). Để trống khóa thì tính năng AI TẮT (trợ lý chỉ chạy theo kịch bản)
  GEMINI_API_KEY: z.string().optional(),
  // Danh sách mô hình thử lần lượt (cách nhau dấu phẩy); mô hình đầu bận thì thử mô hình sau
  GEMINI_MODELS: z
    .string()
    .default('gemini-flash-lite-latest,gemini-3.1-flash-lite,gemini-2.5-flash-lite'),
  // Trần số câu hỏi AI mỗi ngày cho cả hệ thống (0 = tắt)
  ASSISTANT_DAILY_LIMIT: z.coerce.number().int().min(0).max(5000).default(200),
  // Cho phép gửi kèm số liệu tối thiểu của CHÍNH người hỏi (phép, chấm công, công việc, hồ sơ) cho AI. Mặc định TẮT.
  ASSISTANT_SHARE_CONTEXT: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  // Cho phép gửi kèm SỐ LIỆU LƯƠNG của chính người hỏi cho AI (cần ASSISTANT_SHARE_CONTEXT=true). Mặc định TẮT.
  ASSISTANT_SHARE_SALARY: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  // Cho phép trợ lý GỬI ĐƠN NGHỈ PHÉP thay người dùng sau khi họ gõ "Xác nhận". Mặc định TẮT.
  ASSISTANT_CAN_SUBMIT_LEAVE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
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
