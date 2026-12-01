// Các quyền là khóa cố định trong mã nguồn. Mỗi tổ chức tự quyết vai trò nào có quyền nào.
export const PERMISSION_KEYS = [
  'org.manage',
  'members.manage',
  'roles.manage',
  'accounts.manage',
  'audit.view',
  'employees.view_all',
  'employees.manage',
  'departments.manage',
  'attendance.view_team',
  'attendance.view_all',
  'leave.approve_team',
  'leave.approve_all',
  'tasks.view_team',
  'tasks.view_all',
  'payroll.view',
  'payroll.manage',
  'payroll.finalize',
  'announcement.send',
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export const PERMISSION_INFO: Record<PermissionKey, { label: string; group: string }> = {
  'org.manage': { label: 'Đổi tên và cài đặt tổ chức', group: 'Tổ chức' },
  'members.manage': { label: 'Quản lý thành viên (đổi vai trò, xóa)', group: 'Tổ chức' },
  'roles.manage': { label: 'Tạo và sửa vai trò', group: 'Tổ chức' },
  'accounts.manage': { label: 'Quản lý tài khoản hệ thống', group: 'Hệ thống' },
  'audit.view': { label: 'Xem nhật ký thao tác', group: 'Hệ thống' },
  'employees.view_all': { label: 'Xem hồ sơ mọi nhân viên', group: 'Nhân sự' },
  'employees.manage': { label: 'Thêm và sửa hồ sơ nhân viên', group: 'Nhân sự' },
  'departments.manage': { label: 'Quản lý phòng ban và chức vụ', group: 'Nhân sự' },
  'attendance.view_team': { label: 'Xem chấm công của cấp dưới', group: 'Chấm công và nghỉ phép' },
  'attendance.view_all': { label: 'Xem chấm công của mọi người', group: 'Chấm công và nghỉ phép' },
  'leave.approve_team': { label: 'Duyệt nghỉ phép của cấp dưới', group: 'Chấm công và nghỉ phép' },
  'leave.approve_all': { label: 'Duyệt nghỉ phép của mọi người', group: 'Chấm công và nghỉ phép' },
  'tasks.view_team': { label: 'Xem công việc của cấp dưới', group: 'Công việc' },
  'tasks.view_all': { label: 'Xem công việc của mọi người', group: 'Công việc' },
  'payroll.view': { label: 'Xem bảng lương', group: 'Bảng lương' },
  'payroll.manage': { label: 'Cấu hình và tính lương', group: 'Bảng lương' },
  'payroll.finalize': { label: 'Chốt bảng lương', group: 'Bảng lương' },
  'announcement.send': { label: 'Gửi thông báo toàn tổ chức', group: 'Thông báo' },
};

export function isPermissionKey(value: string): value is PermissionKey {
  return (PERMISSION_KEYS as readonly string[]).includes(value);
}

export type RoleTemplate = {
  name: string;
  description: string;
  isOwner?: boolean;
  permissions: PermissionKey[];
};

export const OWNER_ROLE_NAME = 'Chủ sở hữu';

// Mẫu vai trò tạo sẵn cho mỗi tổ chức mới; tổ chức sửa lại theo ý
export const ROLE_TEMPLATES: RoleTemplate[] = [
  {
    name: OWNER_ROLE_NAME,
    description: 'Toàn quyền trong tổ chức (giám đốc)',
    isOwner: true,
    permissions: [],
  },
  {
    name: 'Quản trị hệ thống',
    description: 'Bộ phận IT: tài khoản, vai trò, nhật ký. Không xem dữ liệu nhân sự và lương',
    permissions: ['members.manage', 'roles.manage', 'accounts.manage', 'audit.view'],
  },
  {
    name: 'Nhân sự',
    description: 'Hồ sơ nhân viên, phòng ban, chấm công, nghỉ phép, cấu hình và tính lương',
    permissions: [
      'employees.view_all',
      'employees.manage',
      'departments.manage',
      'attendance.view_all',
      'leave.approve_all',
      'tasks.view_all',
      'payroll.view',
      'payroll.manage',
    ],
  },
  {
    name: 'Kế toán',
    description: 'Xem và tính lương, xem chấm công',
    permissions: ['payroll.view', 'payroll.manage', 'attendance.view_all'],
  },
  {
    name: 'Quản lý',
    description: 'Trưởng phòng, thư ký: quản lý cấp dưới',
    permissions: [
      'attendance.view_team',
      'leave.approve_team',
      'tasks.view_team',
      'announcement.send',
    ],
  },
  {
    name: 'Nhân viên',
    description: 'Chỉ dữ liệu của chính mình',
    permissions: [],
  },
];

// Vai trò cũ của tài khoản -> tên mẫu vai trò trong tổ chức mặc định
export type LegacyRole = 'ADMIN' | 'HR' | 'MANAGER' | 'EMPLOYEE';

export function templateNameForLegacyRole(role: LegacyRole): string {
  switch (role) {
    case 'ADMIN':
      return 'Quản trị hệ thống';
    case 'HR':
      return 'Nhân sự';
    case 'MANAGER':
      return 'Quản lý';
    default:
      return 'Nhân viên';
  }
}