import { ApiError, apiFetch } from './http';

export type AttendanceRecord = {
  id: string;
  workDate: string; // YYYY-MM-DD
  checkInAt: string; // thời điểm dạng ISO
  checkOutAt: string | null;
  workedMinutes: number | null;
};

export type TodayStatus = {
  today: string;
  serverTime: string;
  record: AttendanceRecord | null;
};

export type MonthResponse = {
  month: string; // YYYY-MM
  records: AttendanceRecord[];
  summary: { daysWorked: number; totalMinutes: number };
};

export type DailyItem = {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  department: string | null;
  record: AttendanceRecord | null;
};

export type DailyResponse = {
  date: string;
  summary: { totalEmployees: number; present: number; absent: number };
  items: DailyItem[];
};

// Trả null nếu tài khoản chưa liên kết hồ sơ nhân viên
export async function getToday(signal?: AbortSignal): Promise<TodayStatus | null> {
  try {
    return await apiFetch<TodayStatus>('/attendance/today', { signal });
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

export function checkIn() {
  return apiFetch<{ record: AttendanceRecord }>('/attendance/check-in', { method: 'POST' });
}

export function checkOut() {
  return apiFetch<{ record: AttendanceRecord }>('/attendance/check-out', { method: 'POST' });
}

export function getMonth(month: string | undefined, signal?: AbortSignal) {
  const query = month ? `?month=${encodeURIComponent(month)}` : '';
  return apiFetch<MonthResponse>(`/attendance/me${query}`, { signal });
}

export function getDaily(date: string | undefined, signal?: AbortSignal) {
  const query = date ? `?date=${encodeURIComponent(date)}` : '';
  return apiFetch<DailyResponse>(`/attendance${query}`, { signal });
}

export type AttendanceReportItem = {
  employeeCode: string;
  fullName: string;
  department: string | null;
  daysWorked: number;
  totalMinutes: number;
  missingCheckout: number;
};

export function getAttendanceReport(month: string) {
  return apiFetch<{ month: string; items: AttendanceReportItem[] }>(`/attendance/report?month=${month}`);
}
