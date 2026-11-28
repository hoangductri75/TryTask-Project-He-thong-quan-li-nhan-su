import { apiFetch } from './http';

export type EmployeeStatus = 'ACTIVE' | 'ON_LEAVE' | 'RESIGNED';

export type Employee = {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  phone: string | null;
  address: string | null;
  dateOfBirth: string | null; // dạng YYYY-MM-DD
  gender: 'MALE' | 'FEMALE' | 'OTHER' | null;
  hireDate: string; // dạng YYYY-MM-DD
  status: EmployeeStatus;
  hasAccount: boolean;
  createdAt: string;
  updatedAt: string;
  department: { id: string; name: string } | null;
  position: { id: string; title: string } | null;
  manager: { id: string; fullName: string } | null;
};

export type EmployeeListResponse = {
  items: Employee[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

export type EmployeeFilters = {
  search?: string;
  departmentId?: string;
  positionId?: string;
  status?: EmployeeStatus;
  page: number;
  pageSize: number;
};

export function listEmployees(filters: EmployeeFilters, signal?: AbortSignal) {
  const params = new URLSearchParams();
  if (filters.search) params.set('search', filters.search);
  if (filters.departmentId) params.set('departmentId', filters.departmentId);
  if (filters.positionId) params.set('positionId', filters.positionId);
  if (filters.status) params.set('status', filters.status);
  params.set('page', String(filters.page));
  params.set('pageSize', String(filters.pageSize));

  return apiFetch<EmployeeListResponse>(`/employees?${params.toString()}`, { signal });
}