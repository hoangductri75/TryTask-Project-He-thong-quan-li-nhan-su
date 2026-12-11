import type { IntentId } from './nlu.js';
import { DEFAULT_SUGGESTIONS } from './types.js';
import type { Answer } from './types.js';

function answer(reply: string, action?: { label: string; to: string }): Answer {
  return { reply, action, suggestions: DEFAULT_SUGGESTIONS };
}

// Câu trả lời cố định theo ý định (hướng dẫn và giao tiếp)
export const KNOWLEDGE: Partial<Record<IntentId, Answer>> = {
  greeting: answer(
    'Xin chào! Mình là Trợ lý TryTask. Mình trả lời nhanh về ngày phép, chấm công, đơn nghỉ và cách dùng hệ thống.',
  ),
  thanks: answer('Không có gì! Cần gì thêm bạn cứ hỏi nhé.'),
  help: answer(
    [
      'Mình có thể giúp bạn:',
      '• Tra cứu của riêng bạn: số ngày phép còn lại, chấm công hôm nay, đơn nghỉ đã gửi.',
      '• Hướng dẫn: xin nghỉ phép, chấm công, xem phiếu lương, quên mật khẩu, ai duyệt đơn, công việc và thông báo.',
      'Mình là trợ lý theo kịch bản nên chỉ trả lời các nội dung này. Câu hỏi khác bạn vui lòng hỏi bộ phận nhân sự.',
    ].join('\n'),
  ),
  how_leave: answer(
    [
      'Cách xin nghỉ phép:',
      '1. Vào mục Nghỉ phép ở menu bên trái.',
      '2. Bấm nút tạo đơn, chọn loại nghỉ (phép năm, nghỉ ốm hoặc nghỉ không lương), chọn ngày và ghi lý do.',
      '3. Gửi đơn. Quản lý trực tiếp hoặc bộ phận nhân sự sẽ duyệt.',
      'Lưu ý: phép năm tối đa 12 ngày mỗi năm, chỉ tính từ thứ Hai đến thứ Sáu; các đơn không được trùng ngày; nghỉ ốm có thể gửi bù trong 7 ngày.',
    ].join('\n'),
    { label: 'Mở trang Nghỉ phép', to: '/leave' },
  ),
  how_attendance: answer(
    [
      'Cách chấm công:',
      '1. Vào mục Chấm công.',
      '2. Bấm nút vào ca khi đến và nút ra ca khi về.',
      'Giờ do máy chủ ghi theo giờ Việt Nam, không sửa được từ thiết bị. Lịch sử theo tháng hiển thị ngay trong trang.',
    ].join('\n'),
    { label: 'Mở trang Chấm công', to: '/attendance' },
  ),
  how_payslip: answer(
    [
      'Phiếu lương nằm ở mục Phiếu lương của tôi.',
      'Phiếu chỉ hiện khi kỳ lương đã được Quản trị viên chốt (bạn sẽ nhận thông báo trên chuông). Bạn chỉ xem được phiếu của chính mình.',
    ].join('\n'),
    { label: 'Mở Phiếu lương của tôi', to: '/payslips' },
  ),
  how_password: answer(
    [
      'Nếu quên mật khẩu: ở trang đăng nhập bấm "Quên mật khẩu?", nhập email, hệ thống gửi liên kết đặt lại (có hiệu lực 1 giờ). Sau khi đổi, các phiên đăng nhập cũ sẽ bị đăng xuất.',
      'Hiện chưa có chức năng đổi mật khẩu khi đang đăng nhập; bạn dùng cách "Quên mật khẩu?" ở trên.',
    ].join('\n'),
  ),
  who_approves: answer(
    [
      'Đơn nghỉ do quản lý trực tiếp của bạn duyệt; bộ phận nhân sự và quản trị có thể duyệt cho mọi người.',
      'Không ai tự duyệt đơn của chính mình, và khi từ chối phải ghi lý do. Bạn xem trạng thái đơn ở mục Nghỉ phép.',
    ].join('\n'),
    { label: 'Mở trang Nghỉ phép', to: '/leave' },
  ),
  how_tasks: answer(
    [
      'Mục Công việc có hai chế độ: Danh sách và Bảng (Kanban 4 cột: Cần làm, Đang làm, Chờ duyệt, Hoàn thành).',
      'Bạn kéo thả thẻ hoặc dùng ô chọn để đổi trạng thái (nếu có quyền), bấm tiêu đề để xem chi tiết và bình luận. Khi được giao việc hoặc có bình luận mới, chuông thông báo sẽ báo.',
    ].join('\n'),
    { label: 'Mở trang Công việc', to: '/tasks' },
  ),
  how_notifications: answer(
    [
      'Chuông ở góc trên bên phải hiện số thông báo chưa đọc (làm mới mỗi 60 giây).',
      'Bấm vào một thông báo để mở nội dung liên quan; có nút "Đánh dấu tất cả đã đọc".',
    ].join('\n'),
  ),
  how_profile: answer(
    [
      'Mục Hồ sơ của tôi cho bạn xem thông tin nhân viên của mình (mã, phòng ban, chức vụ, ngày vào làm).',
      'Muốn sửa thông tin, bạn liên hệ bộ phận nhân sự.',
    ].join('\n'),
    { label: 'Mở Hồ sơ của tôi', to: '/me' },
  ),
};

export const FALLBACK: Answer = {
  reply:
    'Mình chưa hiểu câu hỏi này. Mình là trợ lý theo kịch bản nên chỉ trả lời một số nội dung nhất định. Bạn thử hỏi một trong các câu dưới đây nhé.',
  suggestions: DEFAULT_SUGGESTIONS,
};

export const NO_PROFILE: Answer = {
  reply:
    'Tài khoản của bạn chưa liên kết với hồ sơ nhân viên nên mình chưa tra cứu được dữ liệu cá nhân. Hãy liên hệ bộ phận nhân sự để được liên kết hồ sơ.',
  suggestions: ['Xin nghỉ phép thế nào?', 'Quên mật khẩu thì làm sao?', 'Bạn làm được gì?'],
};

// Tạm thời: chưa tra công việc thật trong phiên bản này
export const TASKS_PLACEHOLDER: Answer = answer(
  'Mình chưa tra được danh sách công việc của bạn trong phiên bản này. Bạn mở mục Công việc để xem việc của mình; việc quá hạn hiện chữ đỏ.',
  { label: 'Mở trang Công việc', to: '/tasks' },
);