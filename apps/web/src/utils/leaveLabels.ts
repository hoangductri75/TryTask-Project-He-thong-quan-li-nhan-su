import { ApiError } from '../api/http';
import type { LeaveStatus, LeaveType } from '../api/leave';
import { formatDate } from './format';

export const leaveTypeLabels: Record<LeaveType, string> = {
  ANNUAL: 'Nghỉ phép năm',
  SICK: 'Nghỉ ốm',
  UNPAID: 'Nghỉ không lương',
};

export const leaveStatusLabels: Record<LeaveStatus, string> = {
  PENDING: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Từ chối',
  CANCELLED: 'Đã hủy',
};

// '2026-12-07', '2026-12-07' -> '07/12/2026'; khác ngày -> '07/12/2026 - 08/12/2026'
export function formatRange(start: string, end: string): string {
  return start === end ? formatDate(start) : `${formatDate(start)} - ${formatDate(end)}`;
}

// Ước tính số ngày làm việc (thứ Hai đến thứ Sáu) để hiện trước khi gửi. Backend mới là nơi tính chính thức.
export function countWeekdays(start: string, end: string): number {
  const dayMs = 24 * 60 * 60 * 1000;
  const from = new Date(`${start}T00:00:00Z`).getTime();
  const to = new Date(`${end}T00:00:00Z`).getTime();
  let count = 0;
  for (let t = from; t <= to; t += dayMs) {
    const day = new Date(t).getUTCDay();
    if (day !== 0 && day !== 6) count += 1;
  }
  return count;
}

// Đổi câu báo lỗi của Backend sang tiếng Việt có dấu
const serverTexts: Record<string, string> = {
  'Tai khoan chua lien ket ho so nhan vien': 'Tài khoản chưa liên kết hồ sơ nhân viên.',
  'Nhan vien khong o trang thai lam viec': 'Hồ sơ của bạn không ở trạng thái đang làm việc.',
  'Ngay ket thuc phai sau hoac bang ngay bat dau': 'Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.',
  'Khoang nghi toi da 60 ngay': 'Một yêu cầu nghỉ tối đa 60 ngày.',
  'Khong the xin nghi cho ngay da qua': 'Không thể xin nghỉ cho ngày đã qua.',
  'Nghi om chi duoc xin lui toi da 7 ngay': 'Nghỉ ốm chỉ được xin lùi tối đa 7 ngày.',
  'Khoang thoi gian khong co ngay lam viec': 'Khoảng thời gian này không có ngày làm việc (thứ Hai đến thứ Sáu).',
  'Khoang thoi gian trung voi yeu cau nghi phep khac': 'Khoảng thời gian này trùng với một yêu cầu nghỉ khác của bạn.',
  'So ngay phep nam con lai khong du': 'Số ngày phép năm còn lại không đủ.',
  'Khong tim thay yeu cau': 'Không tìm thấy yêu cầu.',
  'Chi huy duoc yeu cau dang cho duyet': 'Chỉ hủy được yêu cầu đang chờ duyệt.',
  'Yeu cau nay da duoc xu ly': 'Yêu cầu này đã được xử lý.',
  'Ban khong the tu duyet yeu cau cua chinh minh': 'Bạn không thể tự duyệt yêu cầu của chính mình.',
  'Ban khong phai nguoi quan ly truc tiep cua nhan vien nay': 'Bạn không phải người quản lý trực tiếp của nhân viên này.',
  'Vui long nhap ly do tu choi': 'Vui lòng nhập lý do từ chối.',
};

export function leaveErrorText(err: unknown): string {
  if (err instanceof ApiError) return serverTexts[err.serverMessage ?? ''] ?? err.message;
  return 'Đã xảy ra lỗi không xác định.';
}