import { useState } from 'react';
import type { FormEvent } from 'react';
import { login } from '../api/auth';
import type { LoginResult } from '../api/auth';

type Props = {
  // Hàm App truyền vào, được gọi khi đăng nhập thành công
  onLoggedIn: (result: LoginResult) => void;
};

export default function LoginPage({ onLoggedIn }: Props) {
  // state = "bộ nhớ" của component; đổi giá trị thì giao diện tự vẽ lại
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); // chặn trình duyệt tự tải lại trang khi gửi form
    setError(null);
    setLoading(true);
    try {
      const result = await login(email.trim(), password);
      onLoggedIn(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đã xảy ra lỗi.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={handleSubmit}>
        <h1>HRM System</h1>
        <p className="subtitle">Đăng nhập để tiếp tục</p>

        {error && (
          <div className="alert-error" role="alert">
            {error}
          </div>
        )}

        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={loading}
          />
        </div>

        <div className="field">
          <label htmlFor="password">Mật khẩu</label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={loading}
          />
        </div>

        <button className="btn-primary" type="submit" disabled={loading}>
          {loading ? 'Đang đăng nhập...' : 'Đăng nhập'}
        </button>
      </form>
    </div>
  );
}