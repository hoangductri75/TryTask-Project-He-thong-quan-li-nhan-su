import { apiFetch } from './http';

export type MyJoinRequest = { id: string; orgName: string; status: 'PENDING' | 'REJECTED'; createdAt: string };
export type MyInvite = { id: string; orgName: string; createdAt: string };
export type JoinItem = {
  id: string;
  email: string;
  fullName: string | null;
  message: string | null;
  createdAt: string;
};
export type JoinOverview = {
  requests: JoinItem[];
  invites: JoinItem[];
  roles: { id: string; name: string }[];
};

// ===== Phía người dùng =====
export function lookupJoinCode(code: string, signal?: AbortSignal) {
  return apiFetch<{ org: { name: string } }>(`/join/lookup?code=${encodeURIComponent(code)}`, { signal });
}

export function sendJoinRequest(input: { code: string; fullName: string; message?: string }) {
  return apiFetch<{ id: string; orgName: string }>('/join/requests', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function getMyJoin(signal?: AbortSignal) {
  return apiFetch<{ requests: MyJoinRequest[]; invites: MyInvite[] }>('/join/mine', { signal });
}

export function cancelJoinRequest(id: string) {
  return apiFetch<void>(`/join/requests/${id}/cancel`, { method: 'POST' });
}

export function acceptInvite(id: string) {
  return apiFetch<{ orgId: string }>(`/join/invites/${id}/accept`, { method: 'POST' });
}

export function declineInvite(id: string) {
  return apiFetch<void>(`/join/invites/${id}/decline`, { method: 'POST' });
}

// ===== Phía tổ chức =====
export async function getJoinCode(orgId: string, signal?: AbortSignal) {
  const data = await apiFetch<{ code: string | null }>(`/orgs/${orgId}/join-code`, { signal });
  return data.code;
}

export async function resetJoinCode(orgId: string) {
  const data = await apiFetch<{ code: string }>(`/orgs/${orgId}/join-code`, { method: 'POST' });
  return data.code;
}

export function disableJoinCode(orgId: string) {
  return apiFetch<void>(`/orgs/${orgId}/join-code`, { method: 'DELETE' });
}

export function getJoinOverview(orgId: string, signal?: AbortSignal) {
  return apiFetch<JoinOverview>(`/orgs/${orgId}/join-requests`, { signal });
}

export function approveJoin(orgId: string, id: string, roleId?: string) {
  return apiFetch<void>(`/orgs/${orgId}/join-requests/${id}/approve`, {
    method: 'POST',
    body: JSON.stringify(roleId ? { roleId } : {}),
  });
}

export function rejectJoin(orgId: string, id: string) {
  return apiFetch<void>(`/orgs/${orgId}/join-requests/${id}/reject`, { method: 'POST' });
}

export function sendInvite(orgId: string, email: string, roleId?: string) {
  return apiFetch<{ id: string }>(`/orgs/${orgId}/invites`, {
    method: 'POST',
    body: JSON.stringify({ email, roleId }),
  });
}
