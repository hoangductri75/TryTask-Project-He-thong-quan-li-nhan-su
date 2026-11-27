import { useState } from 'react';
import { Outlet } from 'react-router';
import Header from './Header';
import Sidebar from './Sidebar';
import './layout.css';

export default function AppLayout() {
  // Chỉ dùng cho màn hình nhỏ: thanh bên có đang bung ra không
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="app-shell">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="app-main">
        <Header onMenuClick={() => setSidebarOpen(true)} />
        <main className="app-content">
          {/* Trang con (Dashboard, Nhân viên...) được chèn vào đây */}
          <Outlet />
        </main>
      </div>
    </div>
  );
}