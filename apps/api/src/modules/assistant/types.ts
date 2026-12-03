// Một câu trả lời của trợ lý
export type Answer = {
  reply: string; // nội dung (nhiều dòng, văn bản thuần)
  action?: { label: string; to: string }; // nút mở một trang trong ứng dụng
  suggestions: string[]; // các câu gợi ý bấm nhanh
};

export const DEFAULT_SUGGESTIONS: string[] = [
  'Tôi còn mấy ngày phép?',
  'Hôm nay tôi đã chấm công chưa?',
  'Đơn nghỉ của tôi duyệt chưa?',
  'Xin nghỉ phép thế nào?',
];