import { apiFetch } from './http';

export type OrgSummary = {
  id: string;
  name: string;
  isDefault: boolean;
  roleName: string;
  isOwner: boolean;
  permissions: string[];
};

export type PermissionInfo = { key: string; label: string; group: string };

export type OrgRoleItem = {
  id: string;
  name: string;
  description: string | null;
  isOwner: boolean;
  permissions: string[];
  memberCount: number;
};

export type OrgMember = {
  userId: string;
  email: string;
  name: string | null;
  workEmail: string | null;
  workPhone: string | null;
  roleId: string;
  roleName: string;
  isOwner: boolean;
  joinedAt: string;
};

export type RoleInput = { name: string; description?: string; permissions: string[] };

export async function listMyOrgs(signal?: AbortSignal): Promise<OrgSummary[]> {
  const data = await apiFetch<{ orgs: OrgSummary[] }>('/orgs/mine', { signal });
  return data.orgs;
}

export function createOrg(name: string, ownerName?: string) {
  return apiFetch<{ org: { id: string; name: string } }>('/orgs', {
    method: 'POST',
    body: JSON.stringify({ name, ownerName }),
  });
}

export function renameOrg(orgId: string, name: string) {
  return apiFetch<void>(`/orgs/${orgId}`, { method: 'PATCH', body: JSON.stringify({ name }) });
}

export async function listPermissions(signal?: AbortSignal): Promise<PermissionInfo[]> {
  const data = await apiFetch<{ permissions: PermissionInfo[] }>('/permissions', { signal });
  return data.permissions;
}

export async function listRoles(orgId: string, signal?: AbortSignal): Promise<OrgRoleItem[]> {
  const data = await apiFetch<{ roles: OrgRoleItem[] }>(`/orgs/${orgId}/roles`, { signal });
  return data.roles;
}

export function createRole(orgId: string, input: RoleInput) {
  return apiFetch<{ role: { id: string; name: string } }>(`/orgs/${orgId}/roles`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateRole(orgId: string, roleId: string, input: RoleInput) {
  return apiFetch<void>(`/orgs/${orgId}/roles/${roleId}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function deleteRole(orgId: string, roleId: string) {
  return apiFetch<void>(`/orgs/${orgId}/roles/${roleId}`, { method: 'DELETE' });
}

export async function listMembers(orgId: string, signal?: AbortSignal): Promise<OrgMember[]> {
  const data = await apiFetch<{ members: OrgMember[] }>(`/orgs/${orgId}/members`, { signal });
  return data.members;
}

export function changeMemberRole(orgId: string, userId: string, roleId: string) {
  return apiFetch<void>(`/orgs/${orgId}/members/${userId}`, {
    method: 'PATCH',
    body: JSON.stringify({ roleId }),
  });
}

export function removeMember(orgId: string, userId: string) {
  return apiFetch<void>(`/orgs/${orgId}/members/${userId}`, { method: 'DELETE' });
}

export function leaveAsOwner(orgId: string, successorUserId: string) {
  return apiFetch<void>(`/orgs/${orgId}/leave-as-owner`, {
    method: 'POST',
    body: JSON.stringify({ successorUserId }),
  });
}

export function deleteMyOrg(orgId: string, confirmName: string) {
  return apiFetch<void>(`/orgs/${orgId}`, { method: 'DELETE', body: JSON.stringify({ confirmName }) });
}
