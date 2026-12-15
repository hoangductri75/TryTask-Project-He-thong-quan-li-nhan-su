import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../auth/useAuth';

export default function RequireAuth() {
  const { user, checking } = useAuth();
  const location = useLocation();

  // Đang kiểm tra phiên cũ: chưa quyết định vội
  if (checking) {
    return <div className="page-loading">Đang tải...</div>;
  }

  // Chưa đăng nhập: chuyển về /login, nhớ lại trang đang định vào
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }

  // Đã đăng nhập: cho hiện trang con bên trong
  return <Outlet />;
}