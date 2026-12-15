import { Link, NavLink } from 'react-router';
import { X } from 'lucide-react';
import { useAuth } from '../../auth/useAuth';
import { useCan } from '../../org/useCan';
import { useOrg } from '../../org/useOrg';
import { navItems } from '../../config/navigation';
import type { NavItem } from '../../config/navigation';

type Props = {
  open: boolean; // trên màn hình nhỏ: thanh bên đang mở hay đóng
  onClose: () => void;
};

export default function Sidebar({ open, onClose }: Props) {
  const { user } = useAuth();
  const { current } = useOrg();
  const can = useCan();
  const isOwner = current?.isOwner === true;

  // Chỉ hiện những mục mà người này có quyền trong tổ chức đang chọn
  const visible = navItems.filter((item) => {
    if (item.ownerOnly) return isOwner;
    if (item.anyOf) return can(...item.anyOf);
    return true;
  });

  const overview = visible.filter((i) => i.group === 'overview');
  const personal = visible.filter((i) => i.group === 'personal');
  const manage = visible.filter((i) => i.group === 'manage');
  const shared = visible.filter((i) => i.group === 'shared');

  // Nhân viên thường không quản lý ai: hiện một danh sách phẳng, không chia nhóm
  const flat = manage.length === 0;

  const renderItem = ({ label, to, icon: Icon }: NavItem) => (
    <NavLink
      key={to}
      to={to}
      end={to === '/attendance'}
      onClick={onClose}
      className={({ isActive }) => `nav-item ${isActive ? 'nav-item--active' : ''}`}
    >
      <Icon size={18} />
      <span>{label}</span>
    </NavLink>
  );

  return (
    <>
      {/* Lớp phủ mờ khi thanh bên mở trên màn hình nhỏ */}
      {open && <div className="sidebar-overlay" onClick={onClose} />}

      <aside className={`sidebar ${open ? 'sidebar--open' : ''}`}>
        <Link className="sidebar-brand sidebar-brand--link" to={user?.isPlatformAdmin && !current ? '/admin' : '/dashboard'} onClick={onClose}>
          <img className="sidebar-logo" src="/logo.png" alt="TryTask" />
          <span className="sidebar-title">TryTask</span>
          <button
            type="button"
            className="icon-btn sidebar-close"
            onClick={(e) => {
              e.preventDefault();
              onClose();
            }}
            aria-label="Đóng menu"
          >
            <X size={20} />
          </button>
        </Link>

        <nav className="sidebar-nav" aria-label="Điều hướng chính">
          {overview.map(renderItem)}

          {flat ? (
            <>
              {personal.map(renderItem)}
              {shared.map(renderItem)}
            </>
          ) : (
            <>
              {personal.length > 0 && <div className="nav-section">Cá nhân</div>}
              {personal.map(renderItem)}
              <div className="nav-section">Quản lý</div>
              {manage.filter((i) => i.to !== '/audit').map(renderItem)}
              {shared.map(renderItem)}
              {manage.filter((i) => i.to === '/audit').map(renderItem)}
            </>
          )}
        </nav>
      </aside>
    </>
  );
}
