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