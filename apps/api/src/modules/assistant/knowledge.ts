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
      '• Hướng dẫn: xin nghỉ phép, chấm công, Lương của tôi và mã PIN, cách tính lương, hồ sơ và ảnh đại diện, chat nội bộ, cấp tài khoản, vai trò và quyền, chuyển hoặc tạo tổ chức, gói thanh toán, công việc và thông báo.',
      'Câu hỏi ngoài các nội dung này bạn vui lòng hỏi bộ phận nhân sự.',
    ].join('\n'),
  ),
  how_leave: answer(
    [
      'Cách xin nghỉ phép:',
      '1. Vào mục Nghỉ phép ở menu bên trái.',
      '2. Bấm nút tạo đơn, chọn loại nghỉ (phép năm, nghỉ ốm hoặc nghỉ không lương), chọn ngày và ghi lý do.',
      '3. Gửi đơn. Quản lý trực tiếp hoặc bộ phận nhân sự sẽ duyệt.',
      'Lưu ý: phép năm tối đa 12 ngày mỗi năm, chỉ tính thứ Hai đến thứ Sáu; các đơn không được trùng ngày; nghỉ ốm có thể gửi bù trong 7 ngày. Chủ sở hữu là cấp cao nhất nên đơn nghỉ được ghi nhận ngay, không cần duyệt.',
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
      'Lương nằm ở mục Lương của tôi và được bảo vệ bằng mã PIN 6 số do bạn tạo.',
      'Bạn xem được thu nhập tạm tính tháng này và lịch sử các tháng đã chốt (công, khấu trừ, thực lĩnh). Bạn chỉ xem được lương của chính mình.',
    ].join('\n'),
    { label: 'Mở Lương của tôi', to: '/payslips' },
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
  how_pin: answer(
    [
      'Mã PIN gồm 6 chữ số do bạn tự tạo, dùng để bảo vệ trang Lương của tôi.',
      '• Lần đầu mở trang Lương của tôi, hệ thống yêu cầu bạn tạo mã PIN.\n• Các lần sau nhập PIN để xem lương; mở khóa có hiệu lực 10 phút, có nút Khóa lại.\n• Nhập sai 5 lần sẽ bị khóa 15 phút.\n• Quên PIN: ở màn hình nhập PIN bấm "Quên mã PIN?" rồi nhập mật khẩu đăng nhập để đặt lại.',
    ].join('\n'),
    { label: 'Mở Lương của tôi', to: '/payslips' },
  ),
  how_avatar: answer(
    [
      'Vào Hồ sơ của tôi:',
      '• Bấm "Đổi ảnh bìa" hoặc biểu tượng máy ảnh cạnh ảnh đại diện để tải ảnh (JPG, PNG, WEBP, GIF, tối đa 8MB).',
      '• Bấm "Sửa thông tin" để đổi họ tên, số điện thoại, ngày sinh, giới tính, địa chỉ.',
      'Mã nhân viên, phòng ban, chức vụ và lương do bộ phận nhân sự quản lý.',
    ].join('\n'),
    { label: 'Mở Hồ sơ của tôi', to: '/me' },
  ),
  how_chat: answer(
    [
      'Bong bóng chat ở góc dưới bên phải để nhắn tin với đồng nghiệp trong cùng tổ chức: gửi tin nhắn, ảnh, video, tệp Word/PDF, và gọi thoại hoặc video.',
      'Chỉ trưởng phòng, quản lý và chủ sở hữu mới tạo được nhóm chat. Trợ lý TryTask nằm ở biểu tượng trên thanh đầu trang.',
    ].join('\n'),
  ),
  how_switch_org: answer(
    [
      'Một tài khoản có thể thuộc nhiều tổ chức, ví dụ là nhân viên ở công ty này và là chủ ở công ty khác.',
      'Bấm tên tổ chức ở góc trên bên trái để chuyển. Mỗi tổ chức có dữ liệu, vai trò và quyền riêng.',
    ].join('\n'),
  ),
  how_create_org: answer(
    [
      'Tạo tổ chức mới: ở bộ chuyển tổ chức (góc trên bên trái) chọn tạo tổ chức, nhập tên công ty.',
      'Bạn là Chủ sở hữu và có đầy đủ chức năng quản lý. Tổ chức mới được dùng thử 3 tháng, sau đó cần chọn gói và thanh toán để tiếp tục.',
    ].join('\n'),
  ),
  how_billing: answer(
    [
      'Chủ sở hữu vào Gói và thanh toán để chọn gói, quét mã QR chuyển khoản và gửi yêu cầu; sau khi quản trị ứng dụng xác nhận, thời hạn được gia hạn.',
      'Hệ thống gửi email nhắc trước khi hết hạn 7, 3 và 1 ngày. Cần hỗ trợ thì dùng mục Hỗ trợ.',
    ].join('\n'),
  ),
  how_account: answer(
    [
      'Cấp tài khoản cho nhân viên: vào Nhân viên, thêm hoặc chọn nhân viên rồi bấm cấp tài khoản và chọn vai trò.',
      '• Email chưa có tài khoản: hệ thống tạo tài khoản và cho bạn mật khẩu tạm một lần.\n• Email đã có tài khoản TryTask: hệ thống liên kết tài khoản đó vào tổ chức, người đó đăng nhập bằng mật khẩu hiện có.',
    ].join('\n'),
  ),
  how_payroll_calc: answer(
    [
      'Cách tính lương theo công:',
      '• Mặc định làm thứ Hai đến thứ Sáu, 8 giờ mỗi ngày, công chuẩn bằng số ngày làm việc của tháng (thường 22); chỉnh riêng từng nhân viên ở cấu hình lương (biểu tượng ví).',
      '• Mỗi công = lương cơ bản chia số công chuẩn (ví dụ lương 22.000.000, công chuẩn 22 thì mỗi công 1.000.000).',
      '• Nghỉ không lương bị trừ công; nghỉ phép năm và nghỉ ốm hưởng theo phần trăm đã cấu hình (mặc định 100%).',
      '• Thưởng chuyên cần chỉ có khi đủ công và không nghỉ không lương.',
      '• Kế toán có thể điều chỉnh tay số công và thêm khoản cộng/trừ ở bảng lương (nút Điều chỉnh) trước khi chốt.',
    ].join('\n'),
    { label: 'Mở Bảng lương', to: '/payroll' },
  ),
  how_roles: answer(
    [
      'Mỗi tổ chức có các vai trò: Chủ sở hữu, Quản trị hệ thống, Nhân sự, Kế toán, Quản lý, Nhân viên. Bạn có thể tạo thêm vai trò và chọn quyền chi tiết.',
      'Vào Tổ chức, mục Vai trò và quyền. Không ai cấp được quyền vượt quá quyền của chính mình.',
    ].join('\n'),
    { label: 'Mở trang Tổ chức', to: '/org' },
  ),
  how_audit: answer(
    'Nhật ký thao tác chỉ dành cho Chủ sở hữu, và chỉ thấy các thao tác trong tổ chức của mình (ai làm gì, lúc nào). Nằm ở mục Nhật ký trong menu.',
  ),
  how_org_chart: answer(
    'Sơ đồ tổ chức hiển thị cây quản lý. Bấm tên một người để xem hồ sơ liên hệ (ảnh, email, số điện thoại, phòng ban).',
    { label: 'Mở Sơ đồ tổ chức', to: '/org-chart' },
  ),
  how_announcement: answer(
    'Người có quyền gửi thông báo vào Tổ chức, mục Thông báo chung, soạn nội dung rồi gửi; mọi thành viên sẽ thấy trên chuông thông báo.',
  ),
  how_profile: answer(
    [
      'Mục Hồ sơ của tôi cho bạn xem và tự sửa thông tin cá nhân (họ tên, điện thoại, ngày sinh, địa chỉ), đổi ảnh đại diện và ảnh bìa.',
      'Mã nhân viên, phòng ban, chức vụ do bộ phận nhân sự quản lý.',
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