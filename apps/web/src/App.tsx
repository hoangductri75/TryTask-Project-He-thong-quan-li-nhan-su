import { useState } from 'react';
import LoginPage from './pages/LoginPage';
import type { LoginResult } from './api/auth';

function App() {
  // Thông tin đăng nhập (kèm token) chỉ giữ trong bộ nhớ của trang, KHÔNG lưu localStorage.
  const [auth, setAuth] = useState<LoginResult | null>(null);

  // Chưa đăng nhập: hiện trang đăng nhập
  if (!auth) {
    return <LoginPage onLoggedIn={setAuth} />;
  }

  // Đã đăng nhập: trang tạm, sẽ được thay bằng giao diện thật ở các bước sau
  return (
    <main className="home">
      <h1>Xin chào</h1>
      <p>
        {auth.user.email} <span className="badge">{auth.user.role}</span>
      </p>
      <p>Bạn đã đăng nhập thành công. Trang chủ sẽ được xây dựng ở các bước tiếp theo.</p>
      <button className="btn-outline" onClick={() => setAuth(null)}>
        Đăng xuất
      </button>
    </main>
  );
}

export default App;