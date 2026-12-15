import { useState } from 'react';
import { Navigate, useLocation } from 'react-router';
import OrgKeyedOutlet from '../OrgKeyedOutlet';
import { useAuth } from '../../auth/useAuth';
import { useOrg } from '../../org/useOrg';
import OrgGate from '../OrgGate';
import Header from './Header';
import Sidebar from './Sidebar';
import './layout.css';

export default function AppLayout() {
  const { user } = useAuth();
  // Chỉ dùng cho màn hình nhỏ: thanh bên có đang bung ra không
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const { orgs, loading } = useOrg();
  const { pathname } = useLocation();
  const isDashboard = pathname === '/dashboard';
  // Chủ ứng dụng chưa thuộc tổ chức nào thì vào thẳng khu quản trị.
  // Nếu cũng là sếp (có tổ chức) thì vào giao diện người dùng và tự chuyển qua lại bằng nút trên đầu trang.
  if (user?.isPlatformAdmin && !loading && orgs.length === 0) return <Navigate to="/admin" replace />;

  return (
    <div className="app-shell">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className={isDashboard ? 'app-main app-main--hero' : 'app-main'}>
        <Header onMenuClick={() => setSidebarOpen(true)} />
        <main className="app-content">
          {/* Trang con (Dashboard, Nhân viên...) được chèn vào đây */}
          <OrgGate>
            <OrgKeyedOutlet />
          </OrgGate>
        </main>
      </div>
    </div>
  );
}