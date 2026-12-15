import { ApiError, apiFetch } from './http';

export type LeaveType = 'ANNUAL' | 'SICK' | 'UNPAID';
export type LeaveStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export type LeaveRequest = {
  id: string;
  type: LeaveType;
  startDate: string; // YYYY-MM-DD
  endDate: string;
  days: number;
  reason: string | null;
  status: LeaveStatus;
  decidedAt: string | null;
  decisionNote: string | null;
  decidedBy: string | null; // email người xử lý
  createdAt: string;
  employee: { id: string; employeeCode: string; fullName: string; department: string | null };
};

export type LeaveBalance = {
  year: number;
  entitlement: number;
  used: number;
  pending: number;
  remaining: number;
};

export type LeaveInput = {
  type: LeaveType;
  startDate: string;
  endDate: string;
  reason: string | null;
};

// Trả null nếu tài khoản chưa liên kết hồ sơ nhân viên
export async function getBalance(signal?: AbortSignal): Promise<LeaveBalance | null> {
  try {
    return await apiFetch<LeaveBalance>('/leave/balance', { signal });
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

export async function listMyRequests(signal?: AbortSignal): Promise<LeaveRequest[]> {
  const data = await apiFetch<{ requests: LeaveRequest[] }>('/leave/me', { signal });
  return data.requests;
}

export function createLeave(input: LeaveInput) {
  return apiFetch<{ request: LeaveRequest }>('/leave/requests', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function cancelLeave(id: string) {
  return apiFetch<void>(`/leave/requests/${id}/cancel`, { method: 'POST' });
}

export async function listApprovals(
  status: LeaveStatus,
  signal?: AbortSignal,
): Promise<LeaveRequest[]> {
  const data = await apiFetch<{ requests: LeaveRequest[] }>(
    `/leave/approvals?status=${encodeURIComponent(status)}`,
    { signal },
  );
  return data.requests;
}

export function decideLeave(id: string, decision: 'APPROVED' | 'REJECTED', note: string | null) {
  return apiFetch<{ request: LeaveRequest }>(`/leave/requests/${id}/decision`, {
    method: 'POST',
    body: JSON.stringify({ decision, note }),
  });
}

export function getLeaveReport(month: string) {
  return apiFetch<{ month: string; requests: LeaveRequest[] }>(`/leave/report?month=${month}`);
}
