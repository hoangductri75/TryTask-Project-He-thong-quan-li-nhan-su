import { NavLink } from 'react-router';
import { X } from 'lucide-react';
import { useAuth } from '../../auth/useAuth';
import { navItems } from '../../config/navigation';

type Props = {
  open: boolean; // trên màn hình nhỏ: thanh bên đang mở hay đóng
  onClose: () => void;
};

export default function Sidebar({ open, onClose }: Props) {
  const { user } = useAuth();

  // Chỉ hiện những mục phù hợp với vai trò của người đang đăng nhập
  const items = navItems.filter(
    (item) => !item.roles || (user !== null && item.roles.includes(user.role)),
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
          {items.map(({ label, to, icon: Icon, ready }) =>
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
            ),
          )}
        </nav>
      </aside>
    </>
  );
}
