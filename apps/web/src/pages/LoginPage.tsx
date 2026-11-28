import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { UnverifiedEmailError, resendVerification } from '../api/auth';
import { useAuth } from '../auth/useAuth';
import GoogleSignInButton from '../components/GoogleSignInButton';
import './AuthPages.css';

export default function LoginPage() {
  const { user, checking, signIn, signInWithGoogle } = useAuth();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsVerify, setNeedsVerify] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Trang người dùng định vào trước khi bị chuyển về đây (mặc định là /dashboard)
  const from = (location.state as { from?: string } | null)?.from ?? '/dashboard';

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setNeedsVerify(false);
    setLoading(true);
    try {
      await signIn(email.trim(), password);
      // Đăng nhập xong, đoạn <Navigate> bên dưới sẽ tự chuyển trang
    } catch (err) {
      if (err instanceof UnverifiedEmailError) setNeedsVerify(true);
      setError(err instanceof Error ? err.message : 'Đã xảy ra lỗi.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async (credential: string) => {
    setError(null);
    setNotice(null);
    setNeedsVerify(false);
    setLoading(true);
    try {
      await signInWithGoogle(credential);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đã xảy ra lỗi.');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setError(null);
    setNotice(null);
    try {
      await resendVerification(email.trim());
      setNotice('Nếu tài khoản cần xác minh, chúng tôi đã gửi lại thư. Hãy kiểm tra hộp thư.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đã xảy ra lỗi.');
    }
  };

  // Đã đăng nhập rồi thì không ở lại trang này
  if (!checking && user) {
    return <Navigate to={from} replace />;
  }

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={handleSubmit}>
        <h1>TryTask</h1>
        <p className="subtitle">Đăng nhập để tiếp tục</p>

        {error && (
          <div className="alert-error" role="alert">
            {error}
            {needsVerify && (
              <>
                {' '}
                <button type="button" className="link-inline" onClick={handleResend}>
                  Gửi lại thư xác minh
                </button>
              </>
            )}
          </div>
        )}

        {notice && (
          <div className="auth-success" role="status">
            {notice}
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

        <div className="auth-links">
          <Link to="/forgot-password">Quên mật khẩu?</Link>
          <Link to="/register">Tạo tài khoản</Link>
        </div>

        {/* Chỉ hiện khi đã cấu hình VITE_GOOGLE_CLIENT_ID */}
        {import.meta.env.VITE_GOOGLE_CLIENT_ID && (
          <>
            <div className="auth-divider">hoặc</div>
            <GoogleSignInButton onCredential={handleGoogle} />
          </>
        )}
      </form>
    </div>
  );
}