import { companyDateString } from '../../config/time.js';
import { prisma } from '../../lib/prisma.js';
import { isWeekday, weekdaysBetween } from '../payroll/payroll-calc.js';
import { DEFAULT_SUGGESTIONS } from './types.js';
import type { Answer } from './types.js';

// Quy định đã chọn: 12 ngày phép năm, chỉ tính thứ Hai đến thứ Sáu
const ANNUAL_DAYS = 12;

function formatDate(date: Date): string {
  const [year, month, day] = date.toISOString().slice(0, 10).split('-');
  return `${day}/${month}/${year}`;
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function leaveTypeLabel(type: string): string {
  if (type.includes('ANNUAL')) return 'Nghỉ phép năm';
  if (type.includes('SICK')) return 'Nghỉ ốm';
  if (type.includes('UNPAID')) return 'Nghỉ không lương';
  return type;
}

function leaveStatusLabel(status: string): string {
  switch (status) {
    case 'PENDING':
      return 'Chờ duyệt';
    case 'APPROVED':
      return 'Đã duyệt';
    case 'REJECTED':
      return 'Bị từ chối';
    case 'CANCELLED':
      return 'Đã hủy';
    default:
      return status;
  }
}

// Đọc một trường ngày giờ theo danh sách tên có thể có
function pickDate(record: Record<string, unknown> | null, keys: string[]): Date | null {
  if (!record) return null;
  for (const key of keys) {
    const value = record[key];
    if (value instanceof Date) return value;
  }
  return null;
}

// ===== Số ngày phép còn lại (của chính người hỏi) =====
export async function answerLeaveBalance(employeeId: string): Promise<Answer> {
  const year = companyDateString().slice(0, 4);
  const yearStart = new Date(`${year}-01-01T00:00:00.000Z`);
  const yearEnd = new Date(`${year}-12-31T00:00:00.000Z`);

  const requests = await prisma.leaveRequest.findMany({
    where: { employeeId, startDate: { lte: yearEnd }, endDate: { gte: yearStart } },
    select: { type: true, status: true, startDate: true, endDate: true },
  });

  let used = 0;
  let pending = 0;
  for (const r of requests) {
    if (!String(r.type).includes('ANNUAL')) continue;

    // Chỉ tính phần nằm trong năm hiện tại, và chỉ các ngày thứ Hai đến thứ Sáu
    const from = r.startDate.getTime() > yearStart.getTime() ? r.startDate : yearStart;
    const to = r.endDate.getTime() < yearEnd.getTime() ? r.endDate : yearEnd;
    const days = weekdaysBetween(from, to).length;

    const status = String(r.status);
    if (status === 'APPROVED') used += days;
    else if (status === 'PENDING') pending += days;
  }

  const remaining = Math.max(0, ANNUAL_DAYS - used);

  return {
    reply: [
      `Năm ${year} bạn có ${ANNUAL_DAYS} ngày phép năm.`,
      `• Đã dùng (đã duyệt): ${used} ngày`,
      `• Đang chờ duyệt: ${pending} ngày`,
      `• Còn lại: ${remaining} ngày`,
      'Số liệu chính thức nằm ở mục Nghỉ phép.',
    ].join('\n'),
    action: { label: 'Mở trang Nghỉ phép', to: '/leave' },
    suggestions: DEFAULT_SUGGESTIONS,
  };
}

// ===== Chấm công hôm nay (của chính người hỏi) =====
export async function answerAttendanceToday(employeeId: string): Promise<Answer> {
  const today = new Date(`${companyDateString()}T00:00:00.000Z`);

  const record = await prisma.attendanceRecord.findFirst({
    where: { employeeId, workDate: today },
  });

  const fields = record as unknown as Record<string, unknown> | null;
  const checkIn = pickDate(fields, ['checkInAt', 'checkIn', 'checkInTime']);
  const checkOut = pickDate(fields, ['checkOutAt', 'checkOut', 'checkOutTime']);

  let reply: string;
  if (checkIn && checkOut) {
    reply = `Hôm nay bạn đã vào ca lúc ${formatTime(checkIn)} và ra ca lúc ${formatTime(checkOut)}.`;
  } else if (checkIn) {
    reply = `Bạn đã vào ca lúc ${formatTime(checkIn)} và chưa ra ca. Nhớ bấm ra ca khi về nhé.`;
  } else if (!isWeekday(today)) {
    reply = 'Hôm nay là cuối tuần nên bạn không cần chấm công.';
  } else {
    reply = 'Hôm nay bạn chưa chấm công. Hãy vào mục Chấm công và bấm vào ca.';
  }

  return {
    reply,
    action: { label: 'Mở trang Chấm công', to: '/attendance' },
    suggestions: DEFAULT_SUGGESTIONS,
  };
}

// ===== Các đơn nghỉ gần đây (của chính người hỏi) =====
export async function answerMyLeaveRequests(employeeId: string): Promise<Answer> {
  const rows = await prisma.leaveRequest.findMany({
    where: { employeeId },
    orderBy: { startDate: 'desc' },
    take: 5,
    select: { type: true, status: true, startDate: true, endDate: true },
  });

  if (rows.length === 0) {
    return {
      reply: 'Bạn chưa gửi đơn nghỉ nào.',
      action: { label: 'Mở trang Nghỉ phép', to: '/leave' },
      suggestions: ['Xin nghỉ phép thế nào?', 'Tôi còn mấy ngày phép?'],
    };
  }

  const lines = rows.map((r) => {
    const range =
      formatDate(r.startDate) === formatDate(r.endDate)
        ? formatDate(r.startDate)
        : `${formatDate(r.startDate)} đến ${formatDate(r.endDate)}`;
    return `• ${range}: ${leaveTypeLabel(String(r.type))}, ${leaveStatusLabel(String(r.status))}`;
  });

  return {
    reply: [`${rows.length} đơn nghỉ gần nhất của bạn:`, ...lines].join('\n'),
    action: { label: 'Mở trang Nghỉ phép', to: '/leave' },
    suggestions: DEFAULT_SUGGESTIONS,
  };
}