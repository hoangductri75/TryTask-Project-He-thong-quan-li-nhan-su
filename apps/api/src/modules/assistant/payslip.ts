import type { FastifyInstance } from 'fastify';
import { employeeWhere } from './leave-flow.js';
import { DEFAULT_SUGGESTIONS } from './types.js';
import type { Answer } from './types.js';

// Nhãn tiếng Việt cho các tên trường thường gặp (khóa đã bỏ gạch dưới và viết thường)
const LABELS: Record<string, string> = {
  basesalary: 'Lương cơ bản',
  netpay: 'Thực nhận',
  netsalary: 'Thực nhận',
  netamount: 'Thực nhận',
  net: 'Thực nhận',
  gross: 'Tổng thu nhập',
  grosspay: 'Tổng thu nhập',
  grosssalary: 'Tổng thu nhập',
  grossamount: 'Tổng thu nhập',
  allowances: 'Phụ cấp',
  totalallowances: 'Phụ cấp',
  allowancetotal: 'Phụ cấp',
  deductions: 'Khấu trừ',
  totaldeductions: 'Khấu trừ',
  deductiontotal: 'Khấu trừ',
  paiddays: 'Ngày công được tính lương',
  standarddays: 'Ngày công chuẩn',
  workingdays: 'Ngày công chuẩn',
  workeddays: 'Ngày đi làm',
  leavedays: 'Ngày nghỉ có lương',
  paidleavedays: 'Ngày nghỉ có lương',
  month: 'Tháng',
  year: 'Năm',
  status: 'Trạng thái',
  label: 'Kỳ lương',
  name: 'Kỳ lương',
  title: 'Kỳ lương',
  startdate: 'Từ ngày',
  periodstart: 'Từ ngày',
  enddate: 'Đến ngày',
  periodend: 'Đến ngày',
  finalizedat: 'Ngày chốt',
};

const MONEY_KEY = /(salary|pay|allowance|deduction|net|gross|total|amount|bonus|tax|insurance)/i;
const MAX_FIELDS = 16;

function normalizedKey(key: string): string {
  const last = key.split('.').pop() ?? key;
  return last.replace(/_/g, '').toLowerCase();
}

function labelOf(key: string): string {
  const known = LABELS[normalizedKey(key)];
  if (known) return known;
  const last = key.split('.').pop() ?? key;
  const text = last.replace(/([A-Z])/g, ' $1').replace(/_/g, ' ').trim().toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function formatValue(key: string, value: unknown): string | null {
  if (typeof value === 'number') return value.toLocaleString('vi-VN');
  if (typeof value === 'boolean') return value ? 'Có' : 'Không';
  if (typeof value !== 'string' || value.trim() === '') return null;

  if (/^\d{4}-\d{2}-\d{2}/.test(value)) {
    const [year, month, day] = value.slice(0, 10).split('-');
    return `${day}/${month}/${year}`;
  }
  if (MONEY_KEY.test(key) && /^-?\d+(\.\d+)?$/.test(value)) return Number(value).toLocaleString('vi-VN');
  return value.slice(0, 80);
}

// Làm phẳng một đối tượng (tối đa 1 cấp lồng nhau), bỏ các trường mã định danh
function flatten(obj: Record<string, unknown>, prefix = '', depth = 0): [string, unknown][] {
  const out: [string, unknown][] = [];
  for (const [key, value] of Object.entries(obj)) {
    if (/(^id$|id$)/i.test(key) || /^(createdAt|updatedAt|created_at|updated_at)$/.test(key)) continue;
    if (value === null || value === undefined || Array.isArray(value)) continue;
    if (typeof value === 'object') {
      if (depth < 1) out.push(...flatten(value as Record<string, unknown>, `${prefix}${key}.`, depth + 1));
      continue;
    }
    out.push([`${prefix}${key}`, value]);
  }
  return out;
}

function extractItems(data: unknown): Record<string, unknown>[] | null {
  if (Array.isArray(data)) return data.filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null);
  if (typeof data === 'object' && data !== null) {
    for (const value of Object.values(data as Record<string, unknown>)) {
      if (Array.isArray(value)) {
        return value.filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null);
      }
    }
  }
  return null;
}

// Lấy phiếu lương của CHÍNH người hỏi bằng chính chức năng Phiếu lương đã có (tự tuân thủ quyền xem).
// null = không tra được; [] = chưa có phiếu nào.
export async function fetchPayslip(app: FastifyInstance, authorization: string | undefined): Promise<string[] | null> {
  if (!authorization) return null;

  const token = authorization.replace(/^Bearer\s+/i, '');
  const decoded = app.jwt.decode<{ sub?: string }>(token);
  const orgId = decoded?.sub ? employeeWhere(decoded.sub).orgId : undefined;
  const response = await app.inject({
    method: 'GET',
    url: '/payroll/me',
    headers: { authorization, ...(orgId ? { 'x-org-id': orgId } : {}) },
  });
  if (response.statusCode !== 200) return null;

  let data: unknown;
  try {
    data = response.json();
  } catch {
    return null;
  }

  const items = extractItems(data);
  if (items === null) return null;
  if (items.length === 0) return [];

  const lines: string[] = [];
  items.slice(0, 2).forEach((item, index) => {
    lines.push(`Phiếu lương ${index + 1}:`);
    for (const [key, value] of flatten(item).slice(0, MAX_FIELDS)) {
      const text = formatValue(key, value);
      if (text !== null) lines.push(`• ${labelOf(key)}: ${text}`);
    }
  });
  return lines;
}

// Câu trả lời cố định (không qua AI) về lương của chính người hỏi
export function salaryAnswer(lines: string[] | null): Answer {
  const action = { label: 'Mở Phiếu lương của tôi', to: '/payslips' };

  if (lines === null) {
    return {
      reply: 'Mình chưa tra được phiếu lương của bạn lúc này. Bạn mở mục Phiếu lương của tôi để xem nhé.',
      action,
      suggestions: DEFAULT_SUGGESTIONS,
    };
  }
  if (lines.length === 0) {
    return {
      reply: 'Bạn chưa có phiếu lương nào để xem (phiếu chỉ hiện sau khi kỳ lương được chốt).',
      action,
      suggestions: DEFAULT_SUGGESTIONS,
    };
  }
  return {
    reply: [...lines, 'Số liệu này không được gửi cho dịch vụ AI.'].join('\n'),
    action,
    suggestions: DEFAULT_SUGGESTIONS,
  };
}
