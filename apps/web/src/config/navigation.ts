import {
  Building2,
  CalendarCheck,
  Clock,
  LayoutDashboard,
  ListTodo,
  Users,
  Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { Role } from '../api/auth';

export type NavItem = {
  label: string;
  to: string;
  icon: LucideIcon;
  roles?: Role[]; // không ghi = mọi vai trò đều thấy
  ready: boolean; // false = module chưa xây, hiện mờ "Sắp có"
};

export const navItems: NavItem[] = [
  { label: 'Tổng quan', to: '/dashboard', icon: LayoutDashboard, ready: true },
  { label: 'Nhân viên', to: '/employees', icon: Users, roles: ['ADMIN', 'HR', 'MANAGER'], ready: false },
  { label: 'Phòng ban', to: '/departments', icon: Building2, roles: ['ADMIN', 'HR', 'MANAGER'], ready: false },
  { label: 'Chấm công', to: '/attendance', icon: Clock, ready: false },
  { label: 'Nghỉ phép & phê duyệt', to: '/leave', icon: CalendarCheck, ready: false },
  { label: 'Công việc', to: '/tasks', icon: ListTodo, ready: false },
  { label: 'Bảng lương', to: '/payroll', icon: Wallet, roles: ['ADMIN', 'HR'], ready: false },
];

// Tên vai trò hiển thị cho người dùng
export const roleLabels: Record<Role, string> = {
  ADMIN: 'Quản trị viên',
  HR: 'Nhân sự',
  MANAGER: 'Quản lý',
  EMPLOYEE: 'Nhân viên',
};