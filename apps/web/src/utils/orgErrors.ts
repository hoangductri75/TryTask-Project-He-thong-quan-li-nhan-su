import { ApiError } from '../api/http';

// Đổi câu báo lỗi của Backend sang tiếng Việt có dấu
const serverTexts: Record<string, string> = {
  'Ten phong ban da ton tai': 'Tên phòng ban đã tồn tại.',
  'Phong ban cha khong ton tai': 'Phòng ban cha không tồn tại.',
  'Phong ban khong the la cha cua chinh no': 'Phòng ban không thể là cha của chính nó.',
  'Khong the chon phong ban con lam phong ban cha': 'Không thể chọn phòng ban con làm phòng ban cha.',
  'Khong tim thay phong ban': 'Không tìm thấy phòng ban (có thể đã bị xóa).',
  'Phong ban con nhan vien hoac phong ban con, khong the xoa':
    'Phòng ban còn nhân viên hoặc còn phòng ban con nên không thể xóa.',
  'Ten chuc vu da ton tai': 'Tên chức vụ đã tồn tại.',
  'Khong tim thay chuc vu': 'Không tìm thấy chức vụ (có thể đã bị xóa).',
  'Chuc vu dang co nhan vien, khong the xoa': 'Chức vụ đang có nhân viên nên không thể xóa.',
};

export function orgErrorText(err: unknown): string {
  if (err instanceof ApiError) return serverTexts[err.serverMessage ?? ''] ?? err.message;
  return 'Đã xảy ra lỗi không xác định.';
}