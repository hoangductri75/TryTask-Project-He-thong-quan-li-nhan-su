import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { resetPassword } from '../api/auth';
import './AuthPages.css';

const MIN_PASSWORD = 12;

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (!token) return;
    if (password.length < MIN_PASSWORD) {
      setError(`Mật khẩu mới cần ít nhất ${MIN_PASSWORD} ký tự.`);
      return;
    }
    if (password !== confirm) {
      setError('Mật khẩu nhập lại không khớp.');
      return;
    }

    setLoading(true);
    try {
      await resetPassword(token, password);
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đã xảy ra lỗi.');
    } finally {
      setLoading(false);
    }
  };

  if (!token) {
    return (
      <div className="login-page">
        <div className="login-card">
          <h1>Đặt lại mật khẩu</h1>
          <div className="alert-error" role="alert">
            Liên kết không hợp lệ hoặc đã hết hạn.
          </div>
          <Link to="/forgot-password" className="btn-link-block">
            Yêu cầu liên kết mới
          </Link>
        </div>
      </div>
    );
  }

  if (done) {
    return (
      <div className="login-page">
        <div className="login-card">
          <h1>Đã đổi mật khẩu</h1>
          <div className="auth-success" role="status">
            Mật khẩu của bạn đã được cập nhật. Mọi phiên đăng nhập cũ đã bị đăng xuất.
          </div>
          <Link to="/login" className="btn-link-block">
            Đăng nhập
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={handleSubmit} noValidate>
        <h1>Đặt lại mật khẩu</h1>
        <p className="subtitle">Nhập mật khẩu mới cho tài khoản của bạn</p>

        {error && (
          <div className="alert-error" role="alert">
            {error}{' '}
            {error.startsWith('Liên kết') && (
              <Link to="/forgot-password" className="link-inline">
                Yêu cầu liên kết mới
              </Link>
            )}
          </div>
        )}

        <div className="field">
          <label htmlFor="new-password">Mật khẩu mới</label>
          <input
            id="new-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={loading}
          />
          <div className="field-hint">Ít nhất {MIN_PASSWORD} ký tự.</div>
        </div>

        <div className="field">
          <label htmlFor="confirm-password">Nhập lại mật khẩu mới</label>
          <input
            id="confirm-password"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            disabled={loading}
          />
        </div>

        <button className="btn-primary" type="submit" disabled={loading}>
          {loading ? 'Đang lưu...' : 'Đổi mật khẩu'}
        </button>
      </form>
    </div>
  );
}