import { LogOut, Menu } from 'lucide-react';
import { useAuth } from '../../auth/useAuth';
import { roleLabels } from '../../config/navigation';
import NotificationBell from './NotificationBell';
import OrgSwitcher from './OrgSwitcher';

type Props = {
  onMenuClick: () => void;
};

export default function Header({ onMenuClick }: Props) {
  const { user, signOut } = useAuth();
  const initial = user?.email.charAt(0).toUpperCase() ?? '?';

  return (
    <header className="header">
      {/* Nút mở menu: chỉ hiện trên màn hình nhỏ */}
      <button className="icon-btn header-menu" onClick={onMenuClick} aria-label="Mở menu">
        <Menu size={20} />
      </button>

      <OrgSwitcher />

      <div className="header-spacer" />

      <NotificationBell />

      <div className="header-user">
        <span className="avatar" aria-hidden="true">
          {initial}
        </span>
        <div className="header-user-info">
          <span className="header-email">{user?.email}</span>
          <span className="badge">{user ? roleLabels[user.role] : ''}</span>
        </div>
        <button className="icon-btn" onClick={signOut} aria-label="Đăng xuất" title="Đăng xuất">
          <LogOut size={18} />
        </button>
      </div>
    </header>
  );
}