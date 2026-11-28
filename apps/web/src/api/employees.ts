import { ApiError, apiFetch } from './http';
import type { Role } from './auth';

export type EmployeeStatus = 'ACTIVE' | 'ON_LEAVE' | 'RESIGNED';
export type Gender = 'MALE' | 'FEMALE' | 'OTHER';

export type Employee = {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  phone: string | null;
  address: string | null;
  dateOfBirth: string | null; // dạng YYYY-MM-DD
  gender: Gender | null;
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

// Dữ liệu gửi lên khi thêm hoặc sửa
export type EmployeeInput = {
  employeeCode: string;
  fullName: string;
  email: string;
  phone: string | null;
  address: string | null;
  dateOfBirth: string | null;
  gender: Gender | null;
  hireDate: string;
  status: EmployeeStatus;
  departmentId: string | null;
  positionId: string | null;
  managerId: string | null;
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

export async function createEmployee(input: EmployeeInput): Promise<Employee> {
  const data = await apiFetch<{ employee: Employee }>('/employees', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.employee;
}

export async function updateEmployee(id: string, input: EmployeeInput): Promise<Employee> {
  const data = await apiFetch<{ employee: Employee }>(`/employees/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return data.employee;
}
// ===== Cấp tài khoản đăng nhập =====
export type CreatedAccount = {
  email: string;
  role: Role;
  temporaryPassword: string;
};

export function createAccount(employeeId: string, role: Role) {
  return apiFetch<CreatedAccount>(`/employees/${employeeId}/account`, {
    method: 'POST',
    body: JSON.stringify({ role }),
  });
}

// ===== Hồ sơ của chính mình; null nếu tài khoản chưa liên kết hồ sơ =====
export async function getMyEmployee(): Promise<Employee | null> {
  try {
    const data = await apiFetch<{ employee: Employee }>('/me/employee');
    return data.employee;
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}