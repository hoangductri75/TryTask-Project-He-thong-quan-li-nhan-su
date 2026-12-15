import { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router';
import OrgKeyedOutlet from '../OrgKeyedOutlet';
import { useAuth } from '../../auth/useAuth';
import { useOrg } from '../../org/useOrg';
import OrgGate from '../OrgGate';
import PermissionPrompt from '../PermissionPrompt';
import PersonModalHost from '../PersonModalHost';
import Header from './Header';
import Sidebar from './Sidebar';
import './layout.css';

export default function AppLayout() {
  const { user } = useAuth();
  // Chỉ dùng cho màn hình nhỏ: thanh bên có đang bung ra không
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Điện thoại: vuốt từ mép trái sang phải thì thanh bên trượt ra, vuốt ngược lại thì thu vào
  useEffect(() => {
    let startX = 0;
    let startY = 0;
    let tracking: 'open' | 'close' | null = null;
    const EDGE = 28;

    const onStart = (e: TouchEvent) => {
      if (window.innerWidth >= 900 || e.touches.length !== 1) return;
      const t = e.touches[0];
      startX = t.clientX;
      startY = t.clientY;
      if (!sidebarOpen && startX <= EDGE) tracking = 'open';
      else if (sidebarOpen) tracking = 'close';
      else tracking = null;
    };
    const onMove = (e: TouchEvent) => {
      if (!tracking) return;
      const t = e.touches[0];
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 12) {
        tracking = null; // đang cuộn dọc
        return;
      }
      if (tracking === 'open' && dx > 50) {
        setSidebarOpen(true);
        tracking = null;
      } else if (tracking === 'close' && dx < -50) {
        setSidebarOpen(false);
        tracking = null;
      }
    };
    const onEnd = () => {
      tracking = null;
    };

    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchmove', onMove, { passive: true });
    document.addEventListener('touchend', onEnd, { passive: true });
    document.addEventListener('touchcancel', onEnd, { passive: true });
    return () => {
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', onEnd);
    };
  }, [sidebarOpen]);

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
      <PersonModalHost />
      <PermissionPrompt />
    </div>
  );
}