import { Navigate, Outlet } from 'react-router';
import { useAuth } from '../auth/useAuth';

// Chỉ tài khoản chủ ứng dụng được vào khu vực /admin
export default function RequirePlatformAdmin() {
  const { user } = useAuth();
  if (!user?.isPlatformAdmin) return <Navigate to="/dashboard" replace />;
  return <Outlet />;
}