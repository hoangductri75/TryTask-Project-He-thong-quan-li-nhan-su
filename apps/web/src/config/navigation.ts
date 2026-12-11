import {
  Briefcase,
  Building2,
  CalendarCheck,
  ClipboardCheck,
  Clock,
  CreditCard,
  MessageCircle,
  LayoutDashboard,
  ListTodo,
  Network,
  Receipt,
  ScrollText,
  User,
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
  { label: 'Hồ sơ của tôi', to: '/me', icon: User, ready: true },
  { label: 'Tổ chức', to: '/organization', icon: Briefcase, ready: true },
  { label: 'Gói và thanh toán', to: '/billing', icon: CreditCard, ready: true },
  { label: 'Hỗ trợ', to: '/support', icon: MessageCircle, ready: true },
  { label: 'Phiếu lương của tôi', to: '/payslips', icon: Receipt, ready: true },
  { label: 'Nhân viên', to: '/employees', icon: Users, roles: ['ADMIN', 'HR'], ready: true },
  { label: 'Phòng ban', to: '/departments', icon: Building2, roles: ['ADMIN', 'HR', 'MANAGER'], ready: true },
  { label: 'Sơ đồ tổ chức', to: '/org-chart', icon: Network, ready: true },
  { label: 'Chấm công', to: '/attendance', icon: Clock, ready: true },
  { label: 'Nghỉ phép', to: '/leave', icon: CalendarCheck, ready: true },
  { label: 'Phê duyệt', to: '/approvals', icon: ClipboardCheck, roles: ['ADMIN', 'HR', 'MANAGER'], ready: true },
  { label: 'Công việc', to: '/tasks', icon: ListTodo, ready: true },
  { label: 'Bảng lương', to: '/payroll', icon: Wallet, roles: ['ADMIN', 'HR'], ready: true },
  { label: 'Nhật ký', to: '/audit', icon: ScrollText, roles: ['ADMIN'], ready: true },
];

// Tên vai trò hiển thị cho người dùng
export const roleLabels: Record<Role, string> = {
  ADMIN: 'Quản trị viên',
  HR: 'Nhân sự',
  MANAGER: 'Quản lý',
  EMPLOYEE: 'Nhân viên',
};