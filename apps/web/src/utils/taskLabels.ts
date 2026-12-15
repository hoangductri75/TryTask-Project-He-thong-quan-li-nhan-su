import { ApiError } from '../api/http';
import type { ApprovalStatus, TaskPriority, TaskStatus } from '../api/tasks';

export const taskStatusLabels: Record<TaskStatus, string> = {
  TODO: 'Cần làm',
  IN_PROGRESS: 'Đang làm',
  REVIEW: 'Chờ duyệt',
  DONE: 'Hoàn thành',
};

export const approvalLabels: Record<ApprovalStatus, string> = {
  NONE: '',
  PENDING: 'Chờ phê duyệt',
  APPROVED: 'Đã phê duyệt',
  REJECTED: 'Bị từ chối',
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
  'Nguoi phe duyet khong ton tai': 'Người phê duyệt không tồn tại.',
  'Ban khong chon duoc nguoi nay lam nguoi phe duyet': 'Bạn chỉ chọn được cấp trên của mình làm người phê duyệt.',
  'Khong the tu phe duyet cong viec cua chinh minh': 'Không thể tự phê duyệt công việc của chính mình.',
  'Ban khong phai nguoi phe duyet hoac cong viec khong cho duyet': 'Bạn không phải người phê duyệt, hoặc công việc này không còn chờ duyệt.',
  'Cong viec dang cho phe duyet, chua the thuc hien': 'Công việc đang chờ phê duyệt, chưa thể thực hiện.',
  'Moi cong viec dinh kem toi da 10 tep': 'Mỗi công việc chỉ đính kèm tối đa 10 tệp.',
  'Tep qua lon (toi da 25MB)': 'Tệp quá lớn (tối đa 25MB).',
  'Dung luong luu tru cua to chuc da day': 'Dung lượng lưu trữ của tổ chức đã đầy. Hãy xóa bớt tệp hoặc nâng cấp gói.',
  'Chi gui duoc anh, video, PDF hoac tai lieu Word, Excel, PowerPoint': 'Chỉ đính kèm được ảnh, video, PDF hoặc tài liệu Word, Excel, PowerPoint.',
  'Ban khong co quyen xoa tep nay': 'Bạn không có quyền xóa tệp này.',
  'Cong viec da bi tu choi phe duyet': 'Công việc đã bị từ chối phê duyệt.',
};

export function taskErrorText(err: unknown): string {
  if (err instanceof ApiError) return serverTexts[err.serverMessage ?? ''] ?? err.message;
  return 'Đã xảy ra lỗi không xác định.';
}