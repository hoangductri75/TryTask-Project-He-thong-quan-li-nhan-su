import { apiFetch } from './http';

export type AdminOrg = {
  id: string;
  name: string;
  isDefault: boolean;
  status: string; // ACTIVE | SUSPENDED
  suspendedReason: string | null;
  suspendedAt: string | null;
  createdAt: string;
  memberCount: number;
  plan: string;
  accessUntil: string | null;
  unreadSupport: number;
  ownerEmail: string | null;
};

export async function listAdminOrgs(signal?: AbortSignal): Promise<AdminOrg[]> {
  const data = await apiFetch<{ orgs: AdminOrg[] }>('/admin/orgs', { signal });
  return data.orgs;
}

export function suspendOrg(id: string, reason: string) {
  return apiFetch<void>(`/admin/orgs/${id}/suspend`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export function unsuspendOrg(id: string) {
  return apiFetch<void>(`/admin/orgs/${id}/unsuspend`, { method: 'POST' });
}

export type AdminPayment = {
  id: string;
  orgId: string;
  orgName: string;
  requesterEmail: string | null;
  months: number;
  maxEmployees: number;
  amount: number;
  discountPercent: number;
  note: string | null;
  status: string;
  rejectReason: string | null;
  createdAt: string;
};

export async function listAdminPayments(signal?: AbortSignal): Promise<AdminPayment[]> {
  const data = await apiFetch<{ payments: AdminPayment[] }>('/admin/payments', { signal });
  return data.payments;
}

export async function getPaymentBill(id: string): Promise<string> {
  const data = await apiFetch<{ billImage: string }>(`/admin/payments/${id}/bill`);
  return data.billImage;
}

export function confirmPayment(id: string) {
  return apiFetch<void>(`/admin/payments/${id}/confirm`, { method: 'POST' });
}

export function rejectPayment(id: string, reason: string) {
  return apiFetch<void>(`/admin/payments/${id}/reject`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export function deleteOrg(id: string, confirmName: string) {
  return apiFetch<void>(`/admin/orgs/${id}`, {
    method: 'DELETE',
    body: JSON.stringify({ confirmName }),
  });
}