import { ApiError } from '../api/http';

const serverTexts: Record<string, string> = {
  'Khong tim thay': 'Không tìm thấy dữ liệu.',
  'Khong tim thay to chuc': 'Không tìm thấy tổ chức.',
  'Khong tim thay vai tro': 'Không tìm thấy vai trò.',
  'Khong tim thay thanh vien': 'Không tìm thấy thành viên.',
  'Ban khong co quyen thuc hien thao tac nay': 'Bạn không có quyền thực hiện thao tác này.',
  'Khong the cap quyen vuot qua quyen cua ban': 'Bạn không thể cấp quyền vượt quá quyền của chính mình.',
  'Ban da dat gioi han so to chuc co the tao': 'Bạn đã đạt giới hạn số tổ chức có thể tạo.',
  'Ten vai tro da ton tai': 'Tên vai trò đã tồn tại.',
  'Khong the sua vai tro chu so huu': 'Không thể sửa vai trò chủ sở hữu.',
  'Khong the xoa vai tro chu so huu': 'Không thể xóa vai trò chủ sở hữu.',
  'Vai tro dang co nguoi su dung, hay doi vai tro cho ho truoc':
    'Vai trò đang có người sử dụng, hãy đổi vai trò cho họ trước.',
  'Khong the doi vai tro cua chinh minh': 'Bạn không thể đổi vai trò của chính mình.',
  'Khong the doi vai tro cua chu so huu': 'Không thể đổi vai trò của chủ sở hữu.',
  'Khong the cap vai tro chu so huu': 'Không thể cấp vai trò chủ sở hữu.',
  'Chu so huu khong the roi hoac bi xoa khoi to chuc': 'Chủ sở hữu không thể rời hoặc bị xóa khỏi tổ chức.',
};

export function teamErrorText(err: unknown): string {
  if (err instanceof ApiError) return serverTexts[err.serverMessage ?? ''] ?? err.message;
  return 'Đã xảy ra lỗi không xác định.';
}