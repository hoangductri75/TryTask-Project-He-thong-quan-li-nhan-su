import { Outlet } from 'react-router';
import { useAuth } from '../auth/useAuth';
import type { Role } from '../api/auth';

type Props = {
  roles: Role[];
};

export default function RequireRole({ roles }: Props) {
  const { user } = useAuth();

  if (!user || !roles.includes(user.role)) {
    return (
      <div className="empty-state">
        <h2>Bạn không có quyền truy cập trang này</h2>
        <p>Vui lòng liên hệ quản trị viên nếu bạn cần quyền xem nội dung này.</p>
      </div>
    );
  }

  return <Outlet />;
}