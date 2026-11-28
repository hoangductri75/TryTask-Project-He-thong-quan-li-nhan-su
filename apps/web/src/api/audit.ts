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

export function listAuditLogs(filters: AuditFilters, signal?: AbortSignal) {
  const params = new URLSearchParams();
  if (filters.action) params.set('action', filters.action);
  if (filters.search) params.set('search', filters.search);
  params.set('page', String(filters.page));
  params.set('pageSize', String(filters.pageSize));

  return apiFetch<AuditLogResponse>(`/audit-logs?${params.toString()}`, { signal });
}