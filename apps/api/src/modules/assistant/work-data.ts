import { companyDateString } from '../../config/time.js';
import { prisma } from '../../lib/prisma.js';
import { weekdaysBetween } from '../payroll/payroll-calc.js';
import { DEFAULT_SUGGESTIONS } from './types.js';
import type { Answer } from './types.js';

export type MonthWork = {
  month: number;
  year: number;
  worked: number; // số ngày đã chấm công (tính tới hôm nay)
  paidLeave: number; // số ngày nghỉ có lương đã duyệt (tính tới hôm nay)
  weekdaysSoFar: number; // số ngày làm việc (thứ Hai đến thứ Sáu) từ đầu tháng tới hôm nay
  weekdaysMonth: number; // tổng số ngày làm việc của cả tháng
  missing: number; // số ngày làm việc chưa có chấm công hoặc nghỉ có lương
};

function pickDate(record: Record<string, unknown>, keys: string[]): Date | null {
  for (const key of keys) {
    const value = record[key];
    if (value instanceof Date) return value;
  }
  return null;
}

// Số công trong tháng hiện tại của chính nhân viên này
export async function getMonthWork(employeeId: string): Promise<MonthWork> {
  const today = companyDateString();
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const monthStart = new Date(Date.UTC(year, month - 1, 1));
  const monthEnd = new Date(Date.UTC(year, month, 0));
  const todayDate = new Date(`${today}T00:00:00.000Z`);

  const records = await prisma.attendanceRecord.findMany({
    where: { employeeId, workDate: { gte: monthStart, lte: todayDate } },
  });

  let worked = 0;
  for (const record of records) {
    const fields = record as unknown as Record<string, unknown>;
    if (pickDate(fields, ['checkInAt', 'checkIn', 'checkInTime'])) worked += 1;
  }

  const leaves = await prisma.leaveRequest.findMany({
    where: { employeeId, startDate: { lte: monthEnd }, endDate: { gte: monthStart } },
    select: { type: true, status: true, startDate: true, endDate: true },
  });

  let paidLeave = 0;
  for (const leave of leaves) {
    if (String(leave.status) !== 'APPROVED' || String(leave.type).includes('UNPAID')) continue;
    const from = leave.startDate.getTime() > monthStart.getTime() ? leave.startDate : monthStart;
    const to = leave.endDate.getTime() < todayDate.getTime() ? leave.endDate : todayDate;
    if (from.getTime() > to.getTime()) continue;
    paidLeave += weekdaysBetween(from, to).length;
  }

  const weekdaysSoFar = weekdaysBetween(monthStart, todayDate).length;
  const weekdaysMonth = weekdaysBetween(monthStart, monthEnd).length;
  const missing = Math.max(0, weekdaysSoFar - worked - paidLeave);

  return { month, year, worked, paidLeave, weekdaysSoFar, weekdaysMonth, missing };
}

export function workContextLines(w: MonthWork): string[] {
  return [
    `Công tháng ${w.month}/${w.year} (tính tới hôm nay, chưa tính ngày lễ): đã chấm công ${w.worked} ngày; nghỉ có lương đã duyệt ${w.paidLeave} ngày; ngày làm việc từ đầu tháng tới nay ${w.weekdaysSoFar}; cả tháng có ${w.weekdaysMonth} ngày làm việc; chưa có công ${w.missing} ngày.`,
  ];
}

// Câu trả lời cố định (không qua AI) về số công của chính người hỏi
export async function answerMyWork(employeeId: string): Promise<Answer> {
  const w = await getMonthWork(employeeId);
  return {
    reply: [
      `Công tháng ${w.month}/${w.year} của bạn (tính tới hôm nay):`,
      `• Đã chấm công: ${w.worked} ngày`,
      `• Nghỉ có lương đã duyệt: ${w.paidLeave} ngày`,
      `• Ngày làm việc từ đầu tháng tới nay: ${w.weekdaysSoFar} ngày (cả tháng có ${w.weekdaysMonth} ngày)`,
      `• Chưa có công: ${w.missing} ngày`,
      'Lưu ý: chưa tính ngày lễ. Số liệu chính thức nằm ở mục Chấm công.',
    ].join('\n'),
    action: { label: 'Mở trang Chấm công', to: '/attendance' },
    suggestions: DEFAULT_SUGGESTIONS,
  };
}
