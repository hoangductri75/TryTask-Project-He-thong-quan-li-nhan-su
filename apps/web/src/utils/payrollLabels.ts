import { ApiError } from '../api/http';
import type { ItemType, PeriodStatus, SalaryItem } from '../api/payroll';

export const itemTypeLabels: Record<ItemType, string> = {
  ALLOWANCE: 'Phụ cấp',
  DEDUCTION: 'Khấu trừ',
};

export const periodStatusLabels: Record<PeriodStatus, string> = {
  DRAFT: 'Bản nháp',
  FINALIZED: 'Đã chốt',
};

// Giới hạn kiểm tra trên giao diện (Backend vẫn kiểm tra lại)
export const SALARY_LIMITS = {
  maxBase: 500_000_000,
  maxFixed: 100_000_000,
  maxPercentBps: 5000, // 50%
  maxItems: 10,
} as const;

// '2026-11' -> 'Tháng 11/2026'
export function formatMonth(month: string): string {
  const [year, monthNumber] = month.split('-');
  return `Tháng ${monthNumber}/${year}`;
}

// Phần vạn -> chữ hiển thị: 1050 -> '10,5'
export function bpsToPercentText(bps: number): string {
  return String(bps / 100).replace('.', ',');
}

// Chữ người dùng gõ -> phần vạn: '10,5' -> 1050; sai định dạng thì trả null
export function percentTextToBps(text: string): number | null {
  const normalized = text.trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  return Math.round(Number(normalized) * 100);
}

// Xem trước tổng phụ cấp, khấu trừ và thực lĩnh khi đủ công (giống cách Backend tính)
export function previewAmounts(baseSalary: number, items: SalaryItem[]) {
  let allowances = 0;
  let deductions = 0;
  for (const item of items) {
    const amount =
      item.kind === 'FIXED' ? item.value : Math.round((baseSalary * item.value) / 10000);
    if (item.type === 'ALLOWANCE') allowances += amount;
    else deductions += amount;
  }
  return { allowances, deductions, net: Math.max(0, baseSalary + allowances - deductions) };
}

// Đổi câu báo lỗi của Backend sang tiếng Việt có dấu
const serverTexts: Record<string, string> = {
  'Khong tim thay nhan vien': 'Không tìm thấy nhân viên.',
  'Ban khong duoc tu sua cau hinh luong cua minh': 'Bạn không được tự sửa cấu hình lương của chính mình.',
  'Tong thu nhap hoac khau tru vuot gioi han cho phep': 'Tổng thu nhập hoặc khấu trừ vượt giới hạn cho phép.',
  'Khong tim thay ky luong': 'Không tìm thấy kỳ lương.',
  'Ky luong thang nay da ton tai': 'Kỳ lương của tháng này đã tồn tại.',
  'Khong the tao ky luong cho thang tuong lai': 'Không thể tạo kỳ lương cho tháng tương lai.',
  'Bang luong da chot, khong the thay doi': 'Bảng lương đã chốt, không thể thay đổi.',
  'Chua tinh luong cho ky nay': 'Chưa tính lương cho kỳ này.',
  'Tai khoan chua lien ket ho so nhan vien': 'Tài khoản chưa liên kết hồ sơ nhân viên.',
};

export function payrollErrorText(err: unknown): string {
  if (err instanceof ApiError) return serverTexts[err.serverMessage ?? ''] ?? err.message;
  return 'Đã xảy ra lỗi không xác định.';
}