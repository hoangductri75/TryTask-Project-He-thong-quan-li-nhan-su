import { useEffect, useState } from 'react';
import LoginPage from './pages/LoginPage';
import { logout, refreshSession } from './api/auth';
import type { LoginResult } from './api/auth';

function App() {
  // Thông tin đăng nhập (kèm access token) chỉ giữ trong bộ nhớ của trang.
  const [auth, setAuth] = useState<LoginResult | null>(null);
  // true = đang kiểm tra xem trình duyệt có phiên đăng nhập cũ không
  const [checking, setChecking] = useState(true);

  // Chạy MỘT LẦN sau khi trang hiện ra: thử khôi phục phiên đăng nhập
  useEffect(() => {
    let cancelled = false;

    refreshSession().then((result) => {
      if (cancelled) return; // trang đã bị thay thế thì bỏ qua kết quả
      setAuth(result);
      setChecking(false);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleLogout = async () => {
    await logout(); // báo Backend thu hồi phiên
    setAuth(null);
  };

  if (checking) {
    return <div className="page-loading">Đang tải...</div>;
  }

  if (!auth) {
    return <LoginPage onLoggedIn={setAuth} />;
  }

  return (
    <main className="home">
      <h1>Xin chào</h1>
      <p>
        {auth.user.email} <span className="badge">{auth.user.role}</span>
      </p>
      <p>Bạn đã đăng nhập thành công. Trang chủ sẽ được xây dựng ở các bước tiếp theo.</p>
      <button className="btn-outline" onClick={handleLogout}>
        Đăng xuất
      </button>
    </main>
  );
}

export default App;