import { apiFetch } from './http';

export type DepartmentOption = {
  id: string;
  name: string;
  description: string | null;
  parentId: string | null;
  employeeCount: number;
};

export type PositionOption = {
  id: string;
  title: string;
  description: string | null;
  employeeCount: number;
};

export async function listDepartments(): Promise<DepartmentOption[]> {
  const data = await apiFetch<{ departments: DepartmentOption[] }>('/departments');
  return data.departments;
}

export async function listPositions(): Promise<PositionOption[]> {
  const data = await apiFetch<{ positions: PositionOption[] }>('/positions');
  return data.positions;
}