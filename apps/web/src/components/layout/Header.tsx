import { Link } from 'react-router';
import { Bot, LogOut, Menu, Shield } from 'lucide-react';
import { useAuth } from '../../auth/useAuth';
import { useOrg } from '../../org/useOrg';
import NotificationBell from './NotificationBell';
import OrgSwitcher from './OrgSwitcher';

type Props = {
  onMenuClick: () => void;
};

export default function Header({ onMenuClick }: Props) {
  const { user, signOut } = useAuth();
  const { current } = useOrg();
  const initial = user?.email.charAt(0).toUpperCase() ?? '?';

  return (
    <header className="header">
      {/* Nút mở menu: chỉ hiện trên màn hình nhỏ */}
      <button className="icon-btn header-menu" onClick={onMenuClick} aria-label="Mở menu">
        <Menu size={20} />
      </button>

      <OrgSwitcher />

      <div className="header-spacer" />

      {user?.isPlatformAdmin && (
        <Link className="btn-outline header-switch" to="/admin" title="Chuyển sang khu quản trị ứng dụng">
          <Shield size={16} />
          <span>Quản trị ứng dụng</span>
        </Link>
      )}

      <button
        className="icon-btn"
        aria-label="Trợ lý TryTask"
        title="Trợ lý TryTask"
        onClick={() => window.dispatchEvent(new Event('trytask:toggle-assistant'))}
      >
        <Bot size={20} />
      </button>

      <NotificationBell />

      <div className="header-user">
        <span className="avatar" aria-hidden="true">
          {initial}
        </span>
        <div className="header-user-info">
          <span className="header-email">{user?.email}</span>
          <span className="badge">{current?.roleName ?? ''}</span>
        </div>
        <button className="icon-btn" onClick={signOut} aria-label="Đăng xuất" title="Đăng xuất">
          <LogOut size={18} />
        </button>
      </div>
    </header>
  );
}