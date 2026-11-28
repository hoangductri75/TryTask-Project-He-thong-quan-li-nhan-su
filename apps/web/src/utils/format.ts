import type { EmployeeStatus } from '../api/employees';

// Múi giờ công ty: giờ hiển thị luôn là giờ Việt Nam, bất kể máy người dùng đặt múi giờ nào
const COMPANY_TIMEZONE = 'Asia/Ho_Chi_Minh';

// '2025-01-11' -> '11/01/2025'
export function formatDate(iso: string | null): string {
  if (!iso) return '—';
  const [year, month, day] = iso.split('-');
  return `${day}/${month}/${year}`;
}

// '2026-11-28T01:02:03.000Z' -> '08:02'
export function formatTime(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('vi-VN', {
    timeZone: COMPANY_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

// 568 -> '9 giờ 28 phút'
export function formatMinutes(minutes: number | null): string {
  if (minutes === null) return '—';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `${hours} giờ ${rest} phút`;
}

export const statusLabels: Record<EmployeeStatus, string> = {
  ACTIVE: 'Đang làm việc',
  ON_LEAVE: 'Tạm nghỉ',
  RESIGNED: 'Đã nghỉ việc',
};