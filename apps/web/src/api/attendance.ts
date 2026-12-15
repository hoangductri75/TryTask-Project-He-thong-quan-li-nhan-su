import { ApiError, apiDownload, apiFetch } from './http';

export type AttendanceRecord = {
  id: string;
  workDate: string; // YYYY-MM-DD
  checkInAt: string; // thời điểm dạng ISO
  checkOutAt: string | null;
  workedMinutes: number | null;
  checkInPlace: string | null;
  checkOutPlace: string | null;
  checkInPhotoId: string | null;
  checkOutPhotoId: string | null;
};

export type AttendanceSettings = { requireLocation: boolean; requirePhoto: boolean; allowWfh: boolean };
export type Office = { id: string; name: string; latitude: number; longitude: number; radiusM: number };
// Minh chứng gửi kèm khi vào/ra ca
export type Proof = { lat?: number; lng?: number; accuracy?: number; photo?: string };

export type TodayStatus = {
  today: string;
  serverTime: string;
  record: AttendanceRecord | null;
  settings: AttendanceSettings;
  offices: Office[];
  wfhToday: boolean;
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
  wfh: boolean;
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

export function checkIn(proof?: Proof) {
  return apiFetch<{ record: AttendanceRecord }>('/attendance/check-in', { method: 'POST', body: JSON.stringify(proof ?? {}) });
}

export function checkOut(proof?: Proof) {
  return apiFetch<{ record: AttendanceRecord }>('/attendance/check-out', { method: 'POST', body: JSON.stringify(proof ?? {}) });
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
  wfhDays: number;
};

export function getAttendanceReport(month: string) {
  return apiFetch<{ month: string; items: AttendanceReportItem[] }>(`/attendance/report?month=${month}`);
}

// ===== Cài đặt chấm công và văn phòng =====
export function getAttendanceSettings(signal?: AbortSignal) {
  return apiFetch<{ settings: AttendanceSettings; offices: Office[] }>('/attendance/settings', { signal });
}

export function saveAttendanceSettings(settings: AttendanceSettings) {
  return apiFetch<{ settings: AttendanceSettings }>('/attendance/settings', { method: 'PUT', body: JSON.stringify(settings) });
}

export type OfficeInput = { name: string; latitude: number; longitude: number; radiusM: number };

export function createOffice(input: OfficeInput) {
  return apiFetch<{ office: Office }>('/attendance/offices', { method: 'POST', body: JSON.stringify(input) });
}

export function updateOffice(id: string, input: OfficeInput) {
  return apiFetch<{ office: Office }>(`/attendance/offices/${id}`, { method: 'PUT', body: JSON.stringify(input) });
}

export function deleteOffice(id: string) {
  return apiFetch<void>(`/attendance/offices/${id}`, { method: 'DELETE' });
}

export async function getPhotoBlob(id: string): Promise<Blob> {
  return apiDownload(`/attendance/photos/${id}`);
}

// ===== Làm việc tại nhà =====
export type WfhStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
export type WfhRequest = {
  id: string;
  startDate: string;
  endDate: string;
  days: number;
  reason: string | null;
  status: WfhStatus;
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
  employee: { id: string; employeeCode: string; fullName: string; department: string | null };
};

export function listMyWfh(signal?: AbortSignal) {
  return apiFetch<{ requests: WfhRequest[] }>('/wfh/me', { signal });
}

export function createWfh(input: { startDate: string; endDate: string; reason?: string }) {
  return apiFetch<{ request: WfhRequest }>('/wfh/requests', { method: 'POST', body: JSON.stringify(input) });
}

export function cancelWfh(id: string) {
  return apiFetch<void>(`/wfh/requests/${id}/cancel`, { method: 'POST' });
}

export function listWfhApprovals(status: 'PENDING' | 'APPROVED' | 'REJECTED', signal?: AbortSignal) {
  return apiFetch<{ requests: WfhRequest[] }>(`/wfh/approvals?status=${status}`, { signal });
}

export function decideWfh(id: string, decision: 'APPROVED' | 'REJECTED', note: string | null) {
  return apiFetch<void>(`/wfh/requests/${id}/decision`, { method: 'POST', body: JSON.stringify({ decision, note }) });
}
