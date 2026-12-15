import { apiFetch } from './http';
import { API_URL } from './auth';
import type { Employee, EmployeeStatus, Gender } from './employees';

// Địa chỉ đầy đủ của ảnh do Backend trả về dạng /public/profile/...
export function fileUrl(path: string | null | undefined): string | null {
  return path ? `${API_URL}${path}` : null;
}

export type ProfileInput = {
  fullName?: string;
  phone?: string | null;
  address?: string | null;
  dateOfBirth?: string | null;
  gender?: Gender | null;
  nationalId?: string | null;
};

export async function updateMyProfile(input: ProfileInput): Promise<Employee> {
  const data = await apiFetch<{ employee: Employee }>('/me/profile', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return data.employee;
}

async function uploadImage(path: string, file: File): Promise<string> {
  const form = new FormData();
  form.append('file', file);
  const data = await apiFetch<{ url: string }>(path, { method: 'POST', body: form });
  return data.url;
}

// Xem đầy đủ số CCCD (chỉ chính chủ, chủ tổ chức hoặc quản lý cấp trên; ngược lại máy chủ trả 403)
export async function revealNationalId(employeeId: string): Promise<string | null> {
  const data = await apiFetch<{ nationalId: string | null }>(`/employees/${employeeId}/national-id`);
  return data.nationalId;
}

export const uploadAvatar = (file: File) => uploadImage('/me/avatar', file);
export const uploadCover = (file: File) => uploadImage('/me/cover', file);

export type Person = {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  phone: string | null;
  status: EmployeeStatus;
  department: { name: string } | null;
  position: { title: string } | null;
  manager: { id: string; fullName: string } | null;
  avatarUrl: string | null;
  coverUrl: string | null;
  nationalIdMasked: string | null;
  userId: string | null; // tài khoản đăng nhập của nhân viên (null nếu chưa có), dùng để nhắn tin
};

export async function getPerson(id: string, signal?: AbortSignal): Promise<Person> {
  const data = await apiFetch<{ person: Person }>(`/people/${id}`, { signal });
  return data.person;
}
