import { useState } from 'react';
import { Navigate } from 'react-router';
import OrgKeyedOutlet from '../OrgKeyedOutlet';
import { useAuth } from '../../auth/useAuth';
import OrgGate from '../OrgGate';
import Header from './Header';
import Sidebar from './Sidebar';
import './layout.css';

export default function AppLayout() {
  const { user } = useAuth();
  // Chỉ dùng cho màn hình nhỏ: thanh bên có đang bung ra không
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Chủ ứng dụng không dùng khu vực nhân sự, chuyển sang trang quản trị
  if (user?.isPlatformAdmin) return <Navigate to="/admin" replace />;

  return (
    <div className="app-shell">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="app-main">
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