import type { ZodError } from 'zod';

// Biến lỗi của Zod thành dạng dễ đọc: chỉ rõ trường nào sai và vì sao
export function formatIssues(error: ZodError) {
  return {
    message: 'Dữ liệu không hợp lệ',
    issues: error.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    })),
  };
}