import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import { forgotPassword } from '../api/auth';
import './AuthPages.css';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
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

    setLoading(true);
    try {
      await forgotPassword(trimmed);
      setSentTo(trimmed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đã xảy ra lỗi.');
    } finally {
      setLoading(false);
    }
  };

  if (sentTo) {
    return (
      <div className="login-page">
        <div className="login-card">
          <h1>Kiểm tra email của bạn</h1>
          <p className="auth-note">
            Nếu <strong>{sentTo}</strong> có tài khoản, chúng tôi đã gửi hướng dẫn đặt lại mật khẩu
            (liên kết có hiệu lực 1 giờ). Nếu không thấy thư, hãy kiểm tra cả thư rác.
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
        <h1>Quên mật khẩu</h1>
        <p className="subtitle">Nhập email để nhận liên kết đặt lại mật khẩu</p>

        {error && (
          <div className="alert-error" role="alert">
            {error}
          </div>
        )}

        <div className="field">
          <label htmlFor="forgot-email">Email</label>
          <input
            id="forgot-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={loading}
          />
        </div>

        <button className="btn-primary" type="submit" disabled={loading}>
          {loading ? 'Đang gửi...' : 'Gửi liên kết'}
        </button>

        <div className="auth-links">
          <Link to="/login">Quay lại đăng nhập</Link>
        </div>
      </form>
    </div>
  );
}