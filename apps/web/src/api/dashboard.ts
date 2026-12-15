import { apiFetch } from './http';

export type DashboardStats = {
  scope: 'COMPANY' | 'TEAM';
  totalEmployees: number;
  activeEmployees: number;
  onLeaveToday: number;
  checkedInToday: number;
  pendingApprovals: number;
  departmentCount: number | null; // chỉ có khi xem toàn công ty
  byDepartment: { id: string; name: string; count: number }[];
};

export function getDashboardStats(signal?: AbortSignal) {
  return apiFetch<DashboardStats>('/dashboard/stats', { signal });
}