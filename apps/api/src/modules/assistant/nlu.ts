export type IntentId =
  | 'leave_balance'
  | 'attendance_today'
  | 'tasks'
  | 'my_leave_requests'
  | 'how_leave'
  | 'how_attendance'
  | 'how_payslip'
  | 'how_password'
  | 'who_approves'
  | 'how_tasks'
  | 'how_notifications'
  | 'how_profile'
  | 'greeting'
  | 'thanks'
  | 'help';

// data = tra dữ liệu thật của người hỏi; faq = hướng dẫn sử dụng; chat = giao tiếp
type Kind = 'data' | 'faq' | 'chat';
type Rule = { id: IntentId; kind: Kind; keywords: Record<string, number> };

// Chuẩn hóa tiếng Việt: chữ thường, bỏ dấu, bỏ ký tự đặc biệt
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Các cụm cho thấy người dùng đang hỏi "làm thế nào / ở đâu"
const HOWTO = [
  'the nao',
  'lam sao',
  'lam the nao',
  'nhu the nao',
  'cach',
  'huong dan',
  'o dau',
  'xem o dau',
  'bang cach nao',
  'lam gi de',
];

// Từ khóa viết KHÔNG DẤU; số là điểm. Khớp theo cả từ/cụm từ.
const RULES: Rule[] = [
  {
    id: 'leave_balance',
    kind: 'data',
    keywords: {
      'ngay phep': 3,
      'phep nam': 3,
      'so du phep': 4,
      'quy phep': 3,
      'con bao nhieu ngay': 2,
      'con may ngay': 2,
      'con bao nhieu phep': 3,
      'con may phep': 3,
      'da nghi': 2,
    },
  },
  {
    id: 'attendance_today',
    kind: 'data',
    keywords: {
      'hom nay': 2,
      'cham cong chua': 4,
      'da cham cong': 4,
      'cham cong': 2,
      'gio vao': 3,
      'gio ra': 3,
      'vao ca chua': 4,
      'ra ca chua': 4,
    },
  },
  {
    id: 'tasks',
    kind: 'data',
    keywords: {
      'cong viec': 3,
      'viec cua toi': 3,
      'qua han': 3,
      'han chot': 3,
      deadline: 3,
      'viec nao': 2,
      'viec phai lam': 3,
      'viec gi': 3,
      'co viec': 2,
      task: 2,
    },
  },
  {
    id: 'my_leave_requests',
    kind: 'data',
    keywords: {
      'don nghi': 3,
      'don xin nghi': 4,
      'duyet chua': 4,
      'don cua toi': 2,
      'trang thai don': 4,
      'don da duyet': 3,
      'bi tu choi': 3,
      'xin nghi chua': 3,
    },
  },
  {
    id: 'how_leave',
    kind: 'faq',
    keywords: {
      'xin nghi': 3,
      'nghi phep': 3,
      'tao don nghi': 4,
      'dang ky nghi': 4,
      'nghi om': 3,
      'nghi khong luong': 3,
    },
  },
  {
    id: 'how_attendance',
    kind: 'faq',
    keywords: {
      'cham cong': 2,
      'vao ca': 2,
      'ra ca': 2,
      'check in': 3,
      'check out': 3,
      'di muon': 3,
      've som': 3,
      'quen cham cong': 4,
    },
  },
  {
    id: 'how_payslip',
    kind: 'faq',
    keywords: {
      'phieu luong': 4,
      'luong cua toi': 4,
      'xem luong': 4,
      'bang luong': 2,
      'tien luong': 3,
      luong: 1,
    },
  },
  {
    id: 'how_password',
    kind: 'faq',
    keywords: {
      'quen mat khau': 5,
      'doi mat khau': 5,
      'dat lai mat khau': 5,
      'mat khau': 3,
      'khong dang nhap duoc': 4,
    },
  },
  {
    id: 'who_approves',
    kind: 'faq',
    keywords: {
      'ai duyet': 5,
      'nguoi duyet': 4,
      'ai phe duyet': 5,
      'sep duyet': 4,
      'quan ly duyet': 4,
      'phe duyet': 2,
      'duyet don': 2,
    },
  },
  {
    id: 'how_tasks',
    kind: 'faq',
    keywords: {
      'tao cong viec': 5,
      'giao viec': 5,
      'bang kanban': 5,
      kanban: 4,
      'binh luan': 3,
      'cong viec': 1,
    },
  },
  {
    id: 'how_notifications',
    kind: 'faq',
    keywords: { 'thong bao': 3, chuong: 3, 'chuong thong bao': 5 },
  },
  {
    id: 'how_profile',
    kind: 'faq',
    keywords: { 'ho so': 3, 'thong tin ca nhan': 4, 'doi thong tin': 4, 'cap nhat thong tin': 4 },
  },
  {
    id: 'greeting',
    kind: 'chat',
    keywords: { 'xin chao': 3, chao: 2, hello: 3, hi: 3, alo: 3, 'chao ban': 3 },
  },
  {
    id: 'thanks',
    kind: 'chat',
    keywords: { 'cam on': 4, thanks: 4, 'thank you': 4, 'cam on ban': 5 },
  },
  {
    id: 'help',
    kind: 'chat',
    keywords: {
      'lam duoc gi': 5,
      giup: 2,
      'tro giup': 4,
      'chuc nang': 3,
      'huong dan': 2,
      'ban la ai': 4,
      'ban biet gi': 4,
      'giup toi': 3,
    },
  },
];

// Trả về ý định phù hợp nhất; null nếu không hiểu
export function detectIntent(message: string): IntentId | null {
  const normalized = normalize(message);
  if (normalized === '') return null;

  const text = ` ${normalized} `;
  const howto = HOWTO.some((k) => text.includes(` ${k} `));

  let best: { id: IntentId; score: number } | null = null;
  for (const rule of RULES) {
    let score = 0;
    for (const [keyword, weight] of Object.entries(rule.keywords)) {
      if (text.includes(` ${keyword} `)) score += weight;
    }
    if (score === 0) continue;

    // Câu hỏi "thế nào / ở đâu" nghiêng về hướng dẫn; còn lại nghiêng về tra dữ liệu
    if (howto && rule.kind === 'faq') score = score * 1.5 + 1;
    if (howto && rule.kind === 'data') score *= 0.5;

    if (!best || score > best.score) best = { id: rule.id, score };
  }

  return best && best.score >= 2 ? best.id : null;
}
