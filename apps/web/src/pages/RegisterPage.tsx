import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, Navigate } from 'react-router';
import { registerAccount } from '../api/auth';
import { useAuth } from '../auth/useAuth';
import GoogleSignInButton from '../components/GoogleSignInButton';
import './AuthPages.css';

const MIN_PASSWORD = 12;

export default function RegisterPage() {
  const { user, checking, signInWithGoogle } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    const trimmed = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError('Email không hợp lệ.');
      return;
    }
    if (password.length < MIN_PASSWORD) {
      setError(`Mật khẩu cần ít nhất ${MIN_PASSWORD} ký tự.`);
      return;
    }
    if (password !== confirm) {
      setError('Mật khẩu nhập lại không khớp.');
      return;
    }

    setLoading(true);
    try {
      await registerAccount(trimmed, password);
      setSentTo(trimmed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đã xảy ra lỗi.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async (credential: string) => {
    setError(null);
    setLoading(true);
    try {
      await signInWithGoogle(credential);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đã xảy ra lỗi.');
    } finally {
      setLoading(false);
    }
  };

  // Đã đăng nhập rồi thì không cần đăng ký
  if (!checking && user) {
    return <Navigate to="/dashboard" replace />;
  }

  // Đăng ký xong: báo kiểm tra email
  if (sentTo) {
    return (
      <div className="login-page">
        <div className="login-card">
          <h1>Kiểm tra email của bạn</h1>
          <p className="auth-note">
            Nếu <strong>{sentTo}</strong> hợp lệ, chúng tôi đã gửi một thư xác minh. Bấm vào liên kết
            trong thư (có hiệu lực 24 giờ) để kích hoạt tài khoản. Nếu không thấy thư, hãy kiểm tra
            cả thư rác.
          </p>
          <Link to="/login" className="btn-link-block">
            Về trang đăng nhập
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={handleSubmit} noValidate>
        <h1>Tạo tài khoản</h1>
        <p className="subtitle">Đăng ký bằng email hoặc tài khoản Google</p>

        {error && (
          <div className="alert-error" role="alert">
            {error}
          </div>
        )}

        <div className="field">
          <label htmlFor="reg-email">Email</label>
          <input
            id="reg-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={loading}
          />
        </div>

        <div className="field">
          <label htmlFor="reg-password">Mật khẩu</label>
          <input
            id="reg-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={loading}
          />
          <div className="field-hint">Ít nhất {MIN_PASSWORD} ký tự.</div>
        </div>

        <div className="field">
          <label htmlFor="reg-confirm">Nhập lại mật khẩu</label>
          <input
            id="reg-confirm"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            disabled={loading}
          />
        </div>

        <button className="btn-primary" type="submit" disabled={loading}>
          {loading ? 'Đang xử lý...' : 'Tạo tài khoản'}
        </button>

        <p className="auth-note" style={{ marginTop: 12, marginBottom: 0 }}>
          Tài khoản mới chưa xem được dữ liệu công ty cho đến khi được liên kết với hồ sơ nhân viên.
        </p>

        {import.meta.env.VITE_GOOGLE_CLIENT_ID && (
          <>
            <div className="auth-divider">hoặc</div>
            <GoogleSignInButton onCredential={handleGoogle} />
          </>
        )}

        <div className="auth-links">
          <span>Đã có tài khoản?</span>
          <Link to="/login">Đăng nhập</Link>
        </div>
      </form>
    </div>
  );
}