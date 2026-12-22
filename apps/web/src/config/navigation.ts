import {
  Briefcase,
  Building2,
  CalendarCheck,
  ClipboardCheck,
  Clock,
  CreditCard,
  LayoutDashboard,
  ListTodo,
  Megaphone,
  MessageCircle,
  MessageSquare,
  Network,
  Receipt,
  ScrollText,
  User,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { Role } from '../api/auth';

export type NavGroup = 'overview' | 'personal' | 'manage' | 'shared';

export type NavItem = {
  label: string;
  to: string;
  icon: LucideIcon;
  group: NavGroup;
  anyOf?: string[]; // cần ít nhất một quyền (chủ sở hữu luôn thấy)
  ownerOnly?: boolean; // chỉ chủ sở hữu
};

// Nhóm quản lý: quyền để vào các trang quản lý nhân sự
const MANAGERIAL = [
  'employees.view_all',
  'employees.manage',
  'departments.manage',
  'attendance.view_team',
  'attendance.view_all',
  'leave.approve_team',
  'leave.approve_all',
];

export const navItems: NavItem[] = [
  { label: 'Tổng quan', to: '/dashboard', icon: LayoutDashboard, group: 'overview' },

  { label: 'Hồ sơ của tôi', to: '/me', icon: User, group: 'personal' },
  { label: 'Lương của tôi', to: '/payslips', icon: Receipt, group: 'personal' },
  { label: 'Chấm công', to: '/attendance', icon: Clock, group: 'personal' },
  { label: 'Nghỉ phép', to: '/leave', icon: CalendarCheck, group: 'personal' },
  { label: 'Công việc', to: '/tasks', icon: ListTodo, group: 'personal' },
  { label: 'Tin nhắn', to: '/chat', icon: MessageSquare, group: 'personal' },
  { label: 'Thông báo', to: '/announcements', icon: Megaphone, group: 'personal' },

  {
    label: 'Tổ chức',
    to: '/organization',
    icon: Briefcase,
    group: 'manage',
    anyOf: ['org.manage', 'members.manage', 'roles.manage', 'accounts.manage', 'announcement.send'],
  },
  { label: 'Gói và thanh toán', to: '/billing', icon: CreditCard, group: 'manage', ownerOnly: true },
  { label: 'Hỗ trợ', to: '/support', icon: MessageCircle, group: 'manage', ownerOnly: true },
  { label: 'Nhân viên', to: '/employees', icon: Users, group: 'manage', anyOf: ['employees.view_all', 'employees.manage'] },
  { label: 'Phòng ban', to: '/departments', icon: Building2, group: 'manage', anyOf: MANAGERIAL },
  {
    label: 'Chấm công nhân viên',
    to: '/attendance/manage',
    icon: UserCheck,
    group: 'manage',
    anyOf: ['attendance.view_team', 'attendance.view_all', 'employees.view_all', 'employees.manage'],
  },
  { label: 'Phê duyệt', to: '/approvals', icon: ClipboardCheck, group: 'manage', anyOf: ['leave.approve_team', 'leave.approve_all'] },
  { label: 'Bảng lương', to: '/payroll', icon: Wallet, group: 'manage', anyOf: ['payroll.view', 'payroll.manage', 'payroll.finalize'] },
  { label: 'Nhật ký', to: '/audit', icon: ScrollText, group: 'manage', ownerOnly: true },

  { label: 'Sơ đồ tổ chức', to: '/org-chart', icon: Network, group: 'shared' },
];

// Tên vai trò cũ (chỉ còn dùng cho tài khoản hệ thống, không dùng để phân quyền)
export const roleLabels: Record<Role, string> = {
  ADMIN: 'Quản trị viên',
  HR: 'Nhân sự',
  MANAGER: 'Quản lý',
  EMPLOYEE: 'Nhân viên',
};
