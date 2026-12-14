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
  | 'how_pin'
  | 'how_avatar'
  | 'how_chat'
  | 'how_switch_org'
  | 'how_create_org'
  | 'how_billing'
  | 'how_account'
  | 'how_payroll_calc'
  | 'how_roles'
  | 'how_audit'
  | 'how_org_chart'
  | 'how_announcement'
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
    id: 'how_pin',
    kind: 'faq',
    keywords: { 'ma pin': 5, pin: 4, 'quen pin': 5, 'doi pin': 5, 'mo khoa luong': 4, 'khoa luong': 3 },
  },
  {
    id: 'how_avatar',
    kind: 'faq',
    keywords: {
      'anh dai dien': 5,
      avatar: 4,
      'anh bia': 5,
      'doi anh': 4,
      'sua thong tin': 3,
      'doi so dien thoai': 4,
      'doi ten': 3,
    },
  },
  {
    id: 'how_chat',
    kind: 'faq',
    keywords: {
      'nhan tin': 5,
      'tin nhan': 4,
      'tao nhom': 5,
      'nhom chat': 5,
      'goi dien': 5,
      'goi video': 5,
      'bong bong chat': 5,
      'gui anh': 3,
      'gui file': 3,
    },
  },
  {
    id: 'how_switch_org',
    kind: 'faq',
    keywords: {
      'chuyen to chuc': 5,
      'doi to chuc': 5,
      'nhieu cong ty': 5,
      'nhieu to chuc': 5,
      'cong ty khac': 4,
      'chuyen cong ty': 5,
    },
  },
  {
    id: 'how_create_org',
    kind: 'faq',
    keywords: {
      'tao to chuc': 5,
      'tao cong ty': 5,
      'lap cong ty': 5,
      'to chuc moi': 4,
      'dang ky cong ty': 4,
      'dung thu': 3,
      'dung thu mien phi': 5,
    },
  },
  {
    id: 'how_billing',
    kind: 'faq',
    keywords: {
      'gia han': 5,
      'thanh toan': 4,
      'goi dich vu': 5,
      'het han': 4,
      'het dung thu': 5,
      'bang gia': 5,
      'bao nhieu tien': 3,
      'chuyen khoan': 3,
      'goi cuoc': 5,
    },
  },
  {
    id: 'how_account',
    kind: 'faq',
    keywords: {
      'cap tai khoan': 5,
      'tao tai khoan': 4,
      'them nhan vien': 5,
      'moi nhan vien': 4,
      'email da co tai khoan': 5,
      'lien ket tai khoan': 5,
      'mat khau tam': 4,
    },
  },
  {
    id: 'how_payroll_calc',
    kind: 'faq',
    keywords: {
      'tinh luong': 5,
      'cach tinh luong': 5,
      'cong chuan': 5,
      '22 cong': 5,
      'luong theo cong': 5,
      'chuyen can': 5,
      'tru cong': 4,
      'tinh cong': 4,
      'cau hinh luong': 5,
      'phu cap': 3,
      'chot luong': 5,
      'ky luong': 4,
    },
  },
  {
    id: 'how_roles',
    kind: 'faq',
    keywords: {
      'phan quyen': 5,
      'vai tro': 4,
      quyen: 2,
      'quyen han': 4,
      'chu so huu': 4,
      'quan tri vien': 3,
      'tao vai tro': 5,
    },
  },
  {
    id: 'how_audit',
    kind: 'faq',
    keywords: { 'nhat ky': 5, 'lich su thao tac': 5, 'ai da sua': 4, 'audit': 4 },
  },
  {
    id: 'how_org_chart',
    kind: 'faq',
    keywords: { 'so do to chuc': 5, 'cap bac': 3, 'ai quan ly': 3, 'phong ban': 2, 'cay to chuc': 4 },
  },
  {
    id: 'how_announcement',
    kind: 'faq',
    keywords: { 'thong bao chung': 5, 'gui thong bao': 5, 'thong bao toan cong ty': 5, 'thong bao cho nhan vien': 5 },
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
