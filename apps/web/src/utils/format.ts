import type { EmployeeStatus } from '../api/employees';

// '2025-01-11' -> '11/01/2025'
export function formatDate(iso: string | null): string {
  if (!iso) return '—';
  const [year, month, day] = iso.split('-');
  return `${day}/${month}/${year}`;
}

export const statusLabels: Record<EmployeeStatus, string> = {
  ACTIVE: 'Đang làm việc',
  ON_LEAVE: 'Tạm nghỉ',
  RESIGNED: 'Đã nghỉ việc',
};