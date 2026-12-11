import { NavLink } from 'react-router';
import { X } from 'lucide-react';
import { useAuth } from '../../auth/useAuth';
import { useOrg } from '../../org/useOrg';
import { navItems } from '../../config/navigation';

type Props = {
  open: boolean; // trên màn hình nhỏ: thanh bên đang mở hay đóng
  onClose: () => void;
};

type NavItem = (typeof navItems)[number];

// Các mục của cá nhân: ai cũng dùng được, kể cả quản lý hay ADMIN
const personalPaths = ['/me', '/payslips', '/attendance', '/leave', '/tasks'];

export default function Sidebar({ open, onClose }: Props) {
  const { user } = useAuth();
  const { current: currentOrg } = useOrg();

  // Chỉ hiện những mục phù hợp với vai trò của người đang đăng nhập
  const items = navItems.filter(
    (item) =>
      ((item.to !== '/billing' && item.to !== '/support') || currentOrg?.isOwner === true) &&
      (!item.roles || (user !== null && item.roles.includes(user.role))),
  );

  const overview = items.filter((item) => item.to === '/dashboard');
  const personal = items.filter((item) => personalPaths.includes(item.to));
  const management = items.filter(
    (item) => item.to !== '/dashboard' && !personalPaths.includes(item.to),
  );

  const renderItem = ({ label, to, icon: Icon, ready }: NavItem) =>
    ready ? (
      <NavLink
        key={to}
        to={to}
        onClick={onClose}
        className={({ isActive }) => `nav-item ${isActive ? 'nav-item--active' : ''}`}
      >
        <Icon size={18} />
        <span>{label}</span>
      </NavLink>
    ) : (
      <div key={to} className="nav-item nav-item--disabled" aria-disabled="true">
        <Icon size={18} />
        <span>{label}</span>
        <span className="nav-soon">Sắp có</span>
      </div>
    );

  return (
    <>
      {/* Lớp phủ mờ khi thanh bên mở trên màn hình nhỏ */}
      {open && <div className="sidebar-overlay" onClick={onClose} />}

      <aside className={`sidebar ${open ? 'sidebar--open' : ''}`}>
        <div className="sidebar-brand">
          <img className="sidebar-logo" src="/logo.png" alt="TryTask" />
          <span className="sidebar-title">TryTask</span>
          <button className="icon-btn sidebar-close" onClick={onClose} aria-label="Đóng menu">
            <X size={20} />
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Điều hướng chính">
          {overview.map(renderItem)}

          {personal.length > 0 && <div className="nav-section">Cá nhân</div>}
          {personal.map(renderItem)}

          {management.length > 0 && <div className="nav-section">Quản lý</div>}
          {management.map(renderItem)}
        </nav>
      </aside>
    </>
  );
}
