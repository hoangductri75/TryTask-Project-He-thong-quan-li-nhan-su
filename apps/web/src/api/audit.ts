import { apiFetch } from './http';

export type AuditLog = {
  id: string;
  createdAt: string; // thời điểm dạng ISO
  actorEmail: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  summary: string | null;
  ip: string | null;
  orgName?: string | null; // chỉ có ở nhật ký cấp hệ thống của chủ ứng dụng
};

export type AuditLogResponse = {
  items: AuditLog[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

export type AuditFilters = {
  action?: string;
  search?: string;
  page: number;
  pageSize: number;
};

export function listAdminAuditLogs(filters: AuditFilters, signal?: AbortSignal) {
  const params = new URLSearchParams();
  if (filters.action) params.set('action', filters.action);
  if (filters.search) params.set('search', filters.search);
  params.set('page', String(filters.page));
  params.set('pageSize', String(filters.pageSize));

  return apiFetch<AuditLogResponse>(`/admin/audit-logs?${params.toString()}`, { signal });
}

export function listAuditLogs(filters: AuditFilters, signal?: AbortSignal) {
  const params = new URLSearchParams();
  if (filters.action) params.set('action', filters.action);
  if (filters.search) params.set('search', filters.search);
  params.set('page', String(filters.page));
  params.set('pageSize', String(filters.pageSize));

  return apiFetch<AuditLogResponse>(`/audit-logs?${params.toString()}`, {
    signal,
    headers: auditToken ? { 'X-Audit-Token': auditToken.token } : {},
  });
}

// Mã PIN nhật ký (do chủ sở hữu đặt cho cả tổ chức): mở khóa có hiệu lực ngắn, gửi kèm tiêu đề X-Audit-Token
let auditToken: { token: string; expiresAt: number; orgId: string } | null = null;
export const hasAuditToken = (orgId: string) =>
  auditToken !== null && auditToken.orgId === orgId && auditToken.expiresAt > Date.now();
export const clearAuditToken = () => {
  auditToken = null;
};
function saveAuditToken(orgId: string, r: { token: string; expiresAt: string }) {
  auditToken = { token: r.token, expiresAt: new Date(r.expiresAt).getTime(), orgId };
}

export function getAuditPinStatus() {
  return apiFetch<{ hasPin: boolean; canResetWithPassword: boolean }>('/audit-pin');
}
export async function setAuditPin(orgId: string, pin: string, currentPin?: string) {
  saveAuditToken(orgId, await apiFetch('/audit-pin', { method: 'POST', body: JSON.stringify({ pin, currentPin }) }));
}
export async function verifyAuditPin(orgId: string, pin: string) {
  saveAuditToken(orgId, await apiFetch('/audit-pin/verify', { method: 'POST', body: JSON.stringify({ pin }) }));
}
export async function resetAuditPin(orgId: string, password: string, pin: string) {
  saveAuditToken(orgId, await apiFetch('/audit-pin/reset', { method: 'POST', body: JSON.stringify({ password, pin }) }));
}
