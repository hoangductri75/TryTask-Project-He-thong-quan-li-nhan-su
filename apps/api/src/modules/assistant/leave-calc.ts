import { companyDateString } from '../../config/time.js';
import { prisma } from '../../lib/prisma.js';
import { weekdaysBetween } from '../payroll/payroll-calc.js';

// Quy định đã chọn: 12 ngày phép năm, chỉ tính thứ Hai đến thứ Sáu
const ANNUAL_DAYS = 12;
const MAX_SPAN_DAYS = 60;
const DAY_MS = 86_400_000;

export type LeaveType = 'ANNUAL' | 'SICK' | 'UNPAID';

export type LeavePlan = {
  type: LeaveType;
  start: string; // YYYY-MM-DD
  end: string; // YYYY-MM-DD
  days: number; // số ngày làm việc (thứ Hai đến thứ Sáu)
  reason: string;
  used: number; // phép năm đã dùng (đã duyệt)
  pending: number; // phép năm đang chờ duyệt
  remainingAfter: number | null; // chỉ có với phép năm
};

export type PlanResult = { ok: true; plan: LeavePlan } | { ok: false; message: string };

// Bỏ dấu nhưng GIỮ dấu / và - để đọc được ngày tháng
export function lite(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s/-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function utc(year: number, month: number, day: number): Date | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  const ok = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return ok ? date : null;
}

function toDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

const WEEKDAY_LABELS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

export function showDate(date: Date): string {
  const [year, month, day] = isoDate(date).split('-');
  return `${WEEKDAY_LABELS[date.getUTCDay()]} ${day}/${month}/${year}`;
}

const WEEKDAY_INDEX: Record<string, number> = {
  'chu nhat': 0,
  'thu hai': 1,
  'thu ba': 2,
  'thu tu': 3,
  'thu nam': 4,
  'thu sau': 5,
  'thu bay': 6,
};

function weekdayDate(name: string, qualifier: string | undefined, today: Date): Date {
  const target = WEEKDAY_INDEX[name] ?? 1;
  const todayWeekday = today.getUTCDay();
  const monday = new Date(today.getTime() - ((todayWeekday + 6) % 7) * DAY_MS);
  const targetOffset = (target + 6) % 7;

  if (qualifier === 'tuan nay') return new Date(monday.getTime() + targetOffset * DAY_MS);
  if (qualifier) return new Date(monday.getTime() + (7 + targetOffset) * DAY_MS);

  // Không nói rõ tuần nào: lần sắp tới sau hôm nay
  let delta = (target - todayWeekday + 7) % 7;
  if (delta === 0) delta = 7;
  return new Date(today.getTime() + delta * DAY_MS);
}

function dateFromParts(day: number, month: number, yearText: string | undefined, today: Date): Date | null {
  if (yearText) {
    let year = Number(yearText);
    if (year < 100) year += 2000;
    return utc(year, month, day);
  }
  const year = today.getUTCFullYear();
  // Tháng đã qua trong năm nay thì hiểu là năm sau; cùng tháng mà ngày đã qua thì giữ nguyên (sẽ báo "đã qua")
  if (month < today.getUTCMonth() + 1) return utc(year + 1, month, day);
  return utc(year, month, day);
}

type Hit = { start: number; end: number; date: Date };

function findDates(text: string, today: Date): Hit[] {
  const hits: Hit[] = [];
  const push = (match: RegExpMatchArray, date: Date | null) => {
    if (!date || match.index === undefined) return;
    hits.push({ start: match.index, end: match.index + match[0].length, date });
  };

  for (const m of text.matchAll(/ngay (\d{1,2}) thang (\d{1,2})(?: nam (\d{4}))?/g)) {
    push(m, dateFromParts(Number(m[1]), Number(m[2]), m[3], today));
  }
  for (const m of text.matchAll(/(\d{1,2}) ?[/-] ?(\d{1,2})(?: ?[/-] ?(\d{2,4}))?/g)) {
    push(m, dateFromParts(Number(m[1]), Number(m[2]), m[3], today));
  }
  for (const m of text.matchAll(/\bngay (mai|kia)\b/g)) {
    push(m, new Date(today.getTime() + (m[1] === 'mai' ? 1 : 2) * DAY_MS));
  }
  for (const m of text.matchAll(/\bhom nay\b/g)) {
    push(m, today);
  }
  for (const m of text.matchAll(/\b(thu hai|thu ba|thu tu|thu nam|thu sau|thu bay|chu nhat)(?: (tuan sau|tuan toi|tuan nay))?\b/g)) {
    push(m, weekdayDate(m[1] ?? 'thu hai', m[2], today));
  }

  hits.sort((a, b) => a.start - b.start);
  const kept: Hit[] = [];
  for (const hit of hits) {
    const last = kept[kept.length - 1];
    if (!last || hit.start >= last.end) kept.push(hit);
  }
  return kept;
}

// Cộng thêm "count" ngày làm việc kể từ ngày bắt đầu (bỏ thứ Bảy, Chủ nhật)
function addWorkdays(start: Date, count: number): Date {
  let date = start;
  let left = count - 1;
  while (left > 0) {
    date = new Date(date.getTime() + DAY_MS);
    const weekday = date.getUTCDay();
    if (weekday !== 0 && weekday !== 6) left -= 1;
  }
  return date;
}

// null = câu không có ngày nào (không phải yêu cầu nghỉ)
export async function buildLeavePlan(employeeId: string, message: string): Promise<PlanResult | null> {
  const text = lite(message);
  const today = toDate(companyDateString());

  const hits = findDates(text, today);
  const first = hits[0];
  if (!first) return null;
  const second = hits[1];

  const start = first.date;
  let end = second ? second.date : first.date;

  if (!second) {
    const duration = /\b(\d{1,2}) ngay\b/.exec(text);
    const count = duration ? Number(duration[1]) : 1;
    if (count > 1 && count <= 30) end = addWorkdays(start, count);
  }

  if (end.getTime() < start.getTime()) {
    return { ok: false, message: 'Ngày kết thúc đang trước ngày bắt đầu. Bạn kiểm tra lại giúp mình nhé.' };
  }
  if (start.getTime() < today.getTime()) {
    return {
      ok: false,
      message: `Ngày bắt đầu (${showDate(start)}) đã qua. Với đơn nghỉ cho ngày đã qua, bạn vui lòng liên hệ bộ phận nhân sự.`,
    };
  }
  if ((end.getTime() - start.getTime()) / DAY_MS > MAX_SPAN_DAYS) {
    return { ok: false, message: `Khoảng nghỉ dài quá ${MAX_SPAN_DAYS} ngày. Bạn chia thành nhiều đơn hoặc liên hệ nhân sự nhé.` };
  }
  if (start.getUTCFullYear() !== end.getUTCFullYear()) {
    return { ok: false, message: 'Đơn nghỉ trải qua hai năm khác nhau. Bạn tách thành hai đơn giúp mình nhé.' };
  }

  const days = weekdaysBetween(start, end).length;
  if (days === 0) {
    return { ok: false, message: 'Khoảng ngày bạn chọn chỉ gồm thứ Bảy và Chủ nhật nên không cần xin nghỉ.' };
  }

  const type: LeaveType = /\b(om|benh|bac si|kham)\b/.test(text)
    ? 'SICK'
    : /khong luong/.test(text)
      ? 'UNPAID'
      : 'ANNUAL';

  const year = start.getUTCFullYear();
  const yearStart = new Date(Date.UTC(year, 0, 1));
  const yearEnd = new Date(Date.UTC(year, 11, 31));
  const requests = await prisma.leaveRequest.findMany({
    where: { employeeId, startDate: { lte: yearEnd }, endDate: { gte: yearStart } },
    select: { type: true, status: true, startDate: true, endDate: true },
  });

  // Kiểm tra trùng với đơn đang chờ hoặc đã duyệt
  for (const r of requests) {
    const status = String(r.status);
    if (status !== 'PENDING' && status !== 'APPROVED') continue;
    if (r.startDate.getTime() <= end.getTime() && r.endDate.getTime() >= start.getTime()) {
      return {
        ok: false,
        message: `Bạn đã có đơn nghỉ ${status === 'APPROVED' ? 'đã duyệt' : 'đang chờ duyệt'} trùng ngày (${showDate(r.startDate)} đến ${showDate(r.endDate)}).`,
      };
    }
  }

  let used = 0;
  let pending = 0;
  for (const r of requests) {
    if (!String(r.type).includes('ANNUAL')) continue;
    const from = r.startDate.getTime() > yearStart.getTime() ? r.startDate : yearStart;
    const to = r.endDate.getTime() < yearEnd.getTime() ? r.endDate : yearEnd;
    const count = weekdaysBetween(from, to).length;
    if (String(r.status) === 'APPROVED') used += count;
    else if (String(r.status) === 'PENDING') pending += count;
  }

  let remainingAfter: number | null = null;
  if (type === 'ANNUAL') {
    const available = Math.max(0, ANNUAL_DAYS - used - pending);
    if (days > available) {
      return {
        ok: false,
        message: `Không đủ phép năm: bạn còn ${available} ngày (tổng ${ANNUAL_DAYS}, đã dùng ${used}, đang chờ duyệt ${pending}) mà đơn này cần ${days} ngày.`,
      };
    }
    remainingAfter = available - days;
  }

  const reasonMatch = /l[ýy]\s*do\s*[:-]?\s*(.+)$/iu.exec(message);
  const reason = (reasonMatch?.[1] ?? '').trim().slice(0, 200) || 'Xin nghỉ phép';

  return {
    ok: true,
    plan: { type, start: isoDate(start), end: isoDate(end), days, reason, used, pending, remainingAfter },
  };
}

const TYPE_LABEL: Record<LeaveType, string> = {
  ANNUAL: 'Nghỉ phép năm',
  SICK: 'Nghỉ ốm',
  UNPAID: 'Nghỉ không lương',
};

export function typeLabel(type: LeaveType): string {
  return TYPE_LABEL[type];
}

export type PlanMode = 'draft' | 'preview' | 'off';

export function describePlan(plan: LeavePlan, mode: PlanMode): string {
  const lines = [mode === 'draft' ? 'Đơn nghỉ nháp (CHƯA gửi):' : 'Tính trước (chưa gửi đơn nào):'];
  lines.push(`• Loại: ${TYPE_LABEL[plan.type]}`);
  lines.push(`• Từ ngày: ${showDate(toDate(plan.start))}`);
  lines.push(`• Đến ngày: ${showDate(toDate(plan.end))}`);
  lines.push(`• Số ngày làm việc: ${plan.days} (chỉ tính thứ Hai đến thứ Sáu, chưa tính ngày lễ)`);
  if (plan.type === 'ANNUAL' && plan.remainingAfter !== null) {
    lines.push(`• Phép năm: đã dùng ${plan.used}, chờ duyệt ${plan.pending}; sau đơn này còn ${plan.remainingAfter} ngày`);
  }
  if (mode === 'draft') {
    lines.push(`• Lý do: ${plan.reason}`);
    lines.push('Gõ "Xác nhận" để gửi đơn, hoặc "Hủy" để bỏ. Bản nháp hết hạn sau 5 phút.');
  } else if (mode === 'preview') {
    lines.push('Đây chỉ là tính trước. Muốn soạn đơn, bạn nói ví dụ: "Xin nghỉ phép từ 10/12 đến 12/12, lý do việc gia đình".');
  } else {
    lines.push('Tính năng gửi đơn tự động đang tắt, bạn mở trang Nghỉ phép để gửi đơn nhé.');
  }
  return lines.join('\n');
}
