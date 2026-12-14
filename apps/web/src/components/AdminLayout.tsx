import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { Building2, LogOut, Menu, MessageCircle, Receipt, ScrollText, User, X } from 'lucide-react';
import { listAdminOrgs, listAdminPayments } from '../api/admin';
import { useAuth } from '../auth/useAuth';
import './layout/layout.css';
import '../pages/AdminPage.css';

export default function AdminLayout() {
  const { user, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [pending, setPending] = useState(0);
  const initial = user?.email.charAt(0).toUpperCase() ?? '?';

  // Số tin nhắn mới và đơn chờ duyệt, tự làm mới mỗi 20 giây
  useEffect(() => {
    let cancelled = false;
    const tick = () => {
      listAdminOrgs()
        .then((orgs) => {
          if (!cancelled) setUnread(orgs.reduce((n, o) => n + o.unreadSupport, 0));
        })
        .catch(() => {});
      listAdminPayments()
        .then((list) => {
          if (!cancelled) setPending(list.filter((p) => p.status === 'PENDING').length);
        })
        .catch(() => {});
    };
    tick();
    const timer = setInterval(tick, 20000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `nav-item ${isActive ? 'nav-item--active' : ''}`;

  return (
    <div className="app-shell">
      {open && <div className="sidebar-overlay" onClick={() => setOpen(false)} />}

      <aside className={`sidebar ${open ? 'sidebar--open' : ''}`}>
        <Link className="sidebar-brand sidebar-brand--link" to="/admin" onClick={() => setOpen(false)}>
          <img className="sidebar-logo" src="/logo.png" alt="TryTask" />
          <span className="sidebar-title">TryTask</span>
          <button
            type="button"
            className="icon-btn sidebar-close"
            onClick={(e) => {
              e.preventDefault();
              setOpen(false);
            }}
            aria-label="Đóng menu"
          >
            <X size={20} />
          </button>
        </Link>

        <nav className="sidebar-nav" aria-label="Quản trị ứng dụng">
          <div className="nav-section">Quản trị ứng dụng</div>
          <NavLink to="/admin" end className={linkClass} onClick={() => setOpen(false)}>
            <Building2 size={18} />
            <span>Doanh nghiệp</span>
          </NavLink>
          <NavLink to="/admin/payments" className={linkClass} onClick={() => setOpen(false)}>
            <Receipt size={18} />
            <span>Thanh toán</span>
            {pending > 0 && <span className="admin-nav-badge">{pending}</span>}
          </NavLink>
          <NavLink to="/admin/support" className={linkClass} onClick={() => setOpen(false)}>
            <MessageCircle size={18} />
            <span>Hỗ trợ</span>
            {unread > 0 && <span className="admin-nav-badge">{unread}</span>}
          </NavLink>
          <NavLink to="/admin/audit" className={linkClass} onClick={() => setOpen(false)}>
            <ScrollText size={18} />
            <span>Nhật ký hệ thống</span>
          </NavLink>
        </nav>
      </aside>

      <div className="app-main">
        <header className="header">
          <button className="icon-btn header-menu" onClick={() => setOpen(true)} aria-label="Mở menu">
            <Menu size={20} />
          </button>
          <div className="header-spacer" />
          <Link className="btn-outline header-switch" to="/dashboard" title="Chuyển sang giao diện người dùng (làm việc trong tổ chức của bạn)">
            <User size={16} />
            <span>Giao diện người dùng</span>
          </Link>
          <div className="header-user">
            <span className="avatar" aria-hidden="true">
              {initial}
            </span>
            <div className="header-user-info">
              <span className="header-email">{user?.email}</span>
              <span className="badge">Chủ ứng dụng</span>
            </div>
            <button className="icon-btn" onClick={signOut} aria-label="Đăng xuất" title="Đăng xuất">
              <LogOut size={18} />
            </button>
          </div>
        </header>
        <main className="app-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}