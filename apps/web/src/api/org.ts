import { apiFetch } from './http';

export type OrgEmployee = {
  id: string;
  employeeCode: string;
  fullName: string;
  managerId: string | null;
  department: string | null;
  position: string | null;
};

export async function getOrgChart(signal?: AbortSignal): Promise<OrgEmployee[]> {
  const data = await apiFetch<{ employees: OrgEmployee[] }>('/org-chart', { signal });
  return data.employees;
}