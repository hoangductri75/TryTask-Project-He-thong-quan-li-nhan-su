import { companyDateString } from '../../config/time.js';
import { prisma } from '../../lib/prisma.js';
import { isWeekday, weekdaysBetween } from '../payroll/payroll-calc.js';
import { normalize } from './nlu.js';
import { formatDue, listOpenTasks, priorityLabel, statusLabel } from './tasks-data.js';

// Quy định đã chọn: 12 ngày phép năm, chỉ tính thứ Hai đến thứ Sáu
const ANNUAL_DAYS = 12;

const WEEKDAY_NAMES = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

// Chỉ gửi số liệu khi câu hỏi thật sự liên quan (tối thiểu hóa dữ liệu gửi đi)
const LEAVE_WORDS = ['nghi', 'phep', 'du lich', 'nghi ngoi', 'nghi phep', 'nghi le', 'nghi tet'];
const ATTENDANCE_WORDS = ['cham cong', 'di muon', 've som', 'vao ca', 'ra ca'];
const TASK_WORDS = [
  'cong viec',
  'viec cua toi',
  'viec nao',
  'viec phai lam',
  'task',
  'tasks',
  'han chot',
  'deadline',
  'qua han',
  'duoc giao',
  'giao viec',
  'uu tien',
  'nhiem vu',
];

function formatDate(date: Date): string {
  const [year, month, day] = date.toISOString().slice(0, 10).split('-');
  return `${day}/${month}/${year}`;
}

function pickDate(record: Record<string, unknown> | null, keys: string[]): Date | null {
  if (!record) return null;
  for (const key of keys) {
    const value = record[key];
    if (value instanceof Date) return value;
  }
  return null;
}

function mentions(text: string, words: string[]): boolean {
  return words.some((word) => text.includes(` ${word} `));
}

export type AiContext = {
  text: string; // khối thông tin gửi kèm (luôn có dòng ngày hôm nay)
  personal: boolean; // có kèm số liệu của người hỏi hay không
};

// Không gửi: tên, email, mã nhân viên, giờ chấm công chính xác, lý do nghỉ, loại nghỉ ốm, lương, mô tả hay bình luận công việc
export async function buildContext(userId: string, message: string): Promise<AiContext> {
  const today = companyDateString();
  const todayDate = new Date(`${today}T00:00:00.000Z`);
  const lines: string[] = [
    `Hôm nay là ${WEEKDAY_NAMES[todayDate.getUTCDay()]}, ${formatDate(todayDate)} (giờ Việt Nam).`,
  ];

  const text = ` ${normalize(message)} `;
  const needLeave = mentions(text, LEAVE_WORDS);
  const needAttendance = mentions(text, ATTENDANCE_WORDS);
  const needTasks = mentions(text, TASK_WORDS);
  if (!needLeave && !needAttendance && !needTasks) return { text: lines.join('\n'), personal: false };

  // Hồ sơ luôn lấy từ TÀI KHOẢN ĐANG ĐĂNG NHẬP
  const employee = await prisma.employee.findUnique({ where: { userId }, select: { id: true } });
  if (!employee) return { text: lines.join('\n'), personal: false };

  if (needLeave) {
    const year = today.slice(0, 4);
    const yearStart = new Date(`${year}-01-01T00:00:00.000Z`);
    const yearEnd = new Date(`${year}-12-31T00:00:00.000Z`);

    const requests = await prisma.leaveRequest.findMany({
      where: { employeeId: employee.id, startDate: { lte: yearEnd }, endDate: { gte: yearStart } },
      orderBy: { startDate: 'asc' },
      select: { type: true, status: true, startDate: true, endDate: true },
    });

    let used = 0;
    let pending = 0;
    const upcoming: string[] = [];

    for (const r of requests) {
      if (!String(r.type).includes('ANNUAL')) continue;

      const from = r.startDate.getTime() > yearStart.getTime() ? r.startDate : yearStart;
      const to = r.endDate.getTime() < yearEnd.getTime() ? r.endDate : yearEnd;
      const days = weekdaysBetween(from, to).length;

      const status = String(r.status);
      if (status === 'APPROVED') used += days;
      else if (status === 'PENDING') pending += days;

      if ((status === 'APPROVED' || status === 'PENDING') && r.endDate.getTime() >= todayDate.getTime()) {
        const range =
          formatDate(r.startDate) === formatDate(r.endDate)
            ? formatDate(r.startDate)
            : `${formatDate(r.startDate)} đến ${formatDate(r.endDate)}`;
        upcoming.push(`${range} (${status === 'APPROVED' ? 'đã duyệt' : 'chờ duyệt'})`);
      }
    }

    const remaining = Math.max(0, ANNUAL_DAYS - used);
    lines.push(
      `Phép năm ${year}: tổng ${ANNUAL_DAYS} ngày; đã dùng ${used}; đang chờ duyệt ${pending}; còn lại ${remaining}.`,
    );
    lines.push(
      upcoming.length > 0
        ? `Các đợt nghỉ phép năm sắp tới: ${upcoming.slice(0, 5).join('; ')}.`
        : 'Chưa có đợt nghỉ phép năm nào sắp tới.',
    );
    lines.push('Quy định: phép năm 12 ngày mỗi năm, chỉ tính thứ Hai đến thứ Sáu.');
  }

  if (needAttendance) {
    const record = await prisma.attendanceRecord.findFirst({
      where: { employeeId: employee.id, workDate: todayDate },
    });
    const fields = record as unknown as Record<string, unknown> | null;
    const checkIn = pickDate(fields, ['checkInAt', 'checkIn', 'checkInTime']);
    const checkOut = pickDate(fields, ['checkOutAt', 'checkOut', 'checkOutTime']);

    if (!isWeekday(todayDate)) lines.push('Chấm công hôm nay: hôm nay là cuối tuần, không cần chấm công.');
    else if (checkIn && checkOut) lines.push('Chấm công hôm nay: đã vào ca và đã ra ca.');
    else if (checkIn) lines.push('Chấm công hôm nay: đã vào ca, chưa ra ca.');
    else lines.push('Chấm công hôm nay: chưa chấm công.');
  }

  if (needTasks) {
    try {
      const tasks = await listOpenTasks(employee.id);
      if (tasks === null) {
        lines.push('Công việc: chưa tra cứu được danh sách công việc.');
      } else if (tasks.length === 0) {
        lines.push('Công việc đang mở được giao cho người dùng: không có.');
      } else {
        lines.push(`Công việc đang mở được giao cho người dùng (tối đa 8, sắp theo hạn):`);
        tasks.forEach((t, index) => {
          const overdue = t.due !== null && t.due.getTime() < todayDate.getTime();
          const priority = priorityLabel(t.priority);
          lines.push(
            `${index + 1}) ${String(t.title).slice(0, 80)} | trạng thái: ${statusLabel(t.status)}${priority ? ` | ưu tiên: ${priority}` : ''} | hạn: ${formatDue(t.due)}${overdue ? ' (QUÁ HẠN)' : ''}`,
          );
        });
      }
    } catch (err) {
      console.error('Loi lay cong viec cho tro ly:', err instanceof Error ? err.message : err);
      lines.push('Công việc: chưa tra cứu được danh sách công việc.');
    }
  }

  return { text: lines.join('\n'), personal: true };
}
