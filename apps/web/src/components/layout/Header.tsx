import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { LogOut, Menu, Shield } from 'lucide-react';
import { useAuth } from '../../auth/useAuth';
import { useOrg } from '../../org/useOrg';
import { getMyEmployee } from '../../api/employees';
import Avatar from '../Avatar';
import NotificationBell from './NotificationBell';
import OrgSwitcher from './OrgSwitcher';

type Props = {
  onMenuClick: () => void;
};

export default function Header({ onMenuClick }: Props) {
  const { user, signOut } = useAuth();
  const { current } = useOrg();
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [name, setName] = useState('');

  // Ảnh đại diện lấy từ hồ sơ nhân viên của tổ chức đang chọn; cập nhật ngay khi đổi ảnh ở trang Hồ sơ
  useEffect(() => {
    let cancelled = false;
    const load = () => {
      if (!current) {
        setAvatarUrl(null);
        return;
      }
      getMyEmployee()
        .then((e) => {
          if (cancelled) return;
          setAvatarUrl(e?.avatarUrl ?? null);
          setName(e?.fullName ?? '');
        })
        .catch(() => setAvatarUrl(null));
    };
    load();
    window.addEventListener('trytask:profile-changed', load);
    return () => {
      cancelled = true;
      window.removeEventListener('trytask:profile-changed', load);
    };
  }, [current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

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

      <NotificationBell />

      <div className="header-user">
        <Link className="header-profile" to="/me" aria-label="Hồ sơ của tôi">
          <Avatar name={name || user?.email || '?'} url={avatarUrl} size={36} />
          <div className="header-user-info">
            <span className="header-email">{user?.email}</span>
            <span className="badge">{current?.roleName ?? ''}</span>
          </div>
        </Link>
        <button className="icon-btn" onClick={signOut} aria-label="Đăng xuất" title="Đăng xuất">
          <LogOut size={18} />
        </button>
      </div>
    </header>
  );
}