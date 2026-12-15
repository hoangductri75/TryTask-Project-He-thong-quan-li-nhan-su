import { ApiError } from '../api/http';

// Các câu báo lỗi của tính năng tham gia tổ chức đã là tiếng Việt có dấu: hiện nguyên văn
export function joinErrorText(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 429) return 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.';
    if (err.serverMessage && err.status !== 400) return err.serverMessage;
    if (err.status === 400) return 'Dữ liệu chưa hợp lệ, vui lòng kiểm tra lại các ô đã nhập.';
    return err.message;
  }
  return 'Đã xảy ra lỗi không xác định.';
}
