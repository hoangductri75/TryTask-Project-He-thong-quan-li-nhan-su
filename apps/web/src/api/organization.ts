import { apiFetch } from './http';

export type DepartmentInput = {
  name: string;
  description: string | null;
  parentId: string | null;
};

export type PositionInput = {
  title: string;
  description: string | null;
};

export function createDepartment(input: DepartmentInput) {
  return apiFetch<unknown>('/departments', { method: 'POST', body: JSON.stringify(input) });
}

export function updateDepartment(id: string, input: DepartmentInput) {
  return apiFetch<unknown>(`/departments/${id}`, { method: 'PATCH', body: JSON.stringify(input) });
}

export function deleteDepartment(id: string) {
  return apiFetch<void>(`/departments/${id}`, { method: 'DELETE' });
}

export function createPosition(input: PositionInput) {
  return apiFetch<unknown>('/positions', { method: 'POST', body: JSON.stringify(input) });
}

export function updatePosition(id: string, input: PositionInput) {
  return apiFetch<unknown>(`/positions/${id}`, { method: 'PATCH', body: JSON.stringify(input) });
}

export function deletePosition(id: string) {
  return apiFetch<void>(`/positions/${id}`, { method: 'DELETE' });
}