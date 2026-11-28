import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { verifyEmail } from '../api/auth';
import './AuthPages.css';

type Outcome = { verified: boolean; linked: boolean };

// Token chỉ dùng được một lần. Ở chế độ phát triển React chạy effect hai lần,
// nên dùng chung MỘT lần gọi cho mỗi token để lần thứ hai không bị báo "đã dùng".
const attempts = new Map<string, Promise<Outcome>>();

function verifyOnce(token: string): Promise<Outcome> {
  let attempt = attempts.get(token);
  if (!attempt) {
    attempt = verifyEmail(token);
    attempts.set(token, attempt);
  }
  return attempt;
}

type State = { token: string; outcome: Outcome | null; error: string | null } | null;

export default function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const [state, setState] = useState<State>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    verifyOnce(token)
      .then((outcome) => {
        if (!cancelled) setState({ token, outcome, error: null });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : 'Đã xảy ra lỗi.';
        setState({ token, outcome: null, error: message });
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  const loading = token !== null && state?.token !== token;

  return (
    <div className="login-page">
      <div className="login-card">
        <h1>Xác minh email</h1>

        {loading && <p className="auth-note">Đang xác minh...</p>}

        {!token && (
          <>
            <div className="alert-error" role="alert">
              Liên kết không hợp lệ hoặc đã hết hạn.
            </div>
            <Link to="/login" className="btn-link-block">
              Về trang đăng nhập
            </Link>
          </>
        )}

        {token && state?.token === token && state.error && (
          <>
            <div className="alert-error" role="alert">
              {state.error}
            </div>
            <p className="auth-note">
              Hãy đăng nhập bằng email và mật khẩu của bạn để nhận lại thư xác minh mới.
            </p>
            <Link to="/login" className="btn-link-block">
              Về trang đăng nhập
            </Link>
          </>
        )}

        {token && state?.token === token && state.outcome && (
          <>
            <div className="auth-success" role="status">
              Email của bạn đã được xác minh.
            </div>
            <p className="auth-note">
              {state.outcome.linked
                ? 'Tài khoản của bạn đã được liên kết với hồ sơ nhân viên có cùng email.'
                : 'Tài khoản chưa được liên kết với hồ sơ nhân viên nào. Hãy liên hệ bộ phận nhân sự để được liên kết trước khi sử dụng các chức năng công ty.'}
            </p>
            <Link to="/login" className="btn-link-block">
              Đăng nhập
            </Link>
          </>
        )}
      </div>
    </div>
  );
}