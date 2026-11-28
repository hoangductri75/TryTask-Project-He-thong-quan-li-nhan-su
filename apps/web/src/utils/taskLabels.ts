import { ApiError } from '../api/http';
import type { TaskPriority, TaskStatus } from '../api/tasks';

export const taskStatusLabels: Record<TaskStatus, string> = {
  TODO: 'Cần làm',
  IN_PROGRESS: 'Đang làm',
  REVIEW: 'Chờ duyệt',
  DONE: 'Hoàn thành',
};

export const priorityLabels: Record<TaskPriority, string> = {
  LOW: 'Thấp',
  MEDIUM: 'Trung bình',
  HIGH: 'Cao',
};

// Ngày hôm nay theo giờ Việt Nam, dạng YYYY-MM-DD
export function todayVN(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
}

// Quá hạn = có hạn chót đã qua và chưa hoàn thành
export function isOverdue(dueDate: string | null, status: TaskStatus): boolean {
  return dueDate !== null && status !== 'DONE' && dueDate < todayVN();
}

// Đổi câu báo lỗi của Backend sang tiếng Việt có dấu
const serverTexts: Record<string, string> = {
  'Tai khoan chua lien ket ho so nhan vien': 'Tài khoản chưa liên kết hồ sơ nhân viên.',
  'Khong tim thay cong viec':
    'Không tìm thấy công việc (có thể đã bị xóa hoặc bạn không có quyền xem).',
  'Ban khong co quyen sua cong viec nay': 'Bạn không có quyền sửa công việc này.',
  'Ban khong co quyen doi trang thai cong viec nay': 'Bạn không có quyền đổi trạng thái công việc này.',
  'Ban khong co quyen xoa cong viec nay': 'Bạn không có quyền xóa công việc này.',
  'Ban khong co quyen xem muc nay': 'Bạn không có quyền xem mục này.',
  'Nguoi duoc giao khong ton tai': 'Người được giao không tồn tại.',
  'Nguoi duoc giao khong o trang thai lam viec': 'Người được giao không ở trạng thái đang làm việc.',
  'Ban khong duoc giao viec cho nguoi nay': 'Bạn không được giao việc cho người này.',
  'Han chot khong the o trong qua khu': 'Hạn chót không thể ở trong quá khứ.',
};

export function taskErrorText(err: unknown): string {
  if (err instanceof ApiError) return serverTexts[err.serverMessage ?? ''] ?? err.message;
  return 'Đã xảy ra lỗi không xác định.';
}