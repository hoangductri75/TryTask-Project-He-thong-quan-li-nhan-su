import { useEffect, useState } from 'react';
import { ApiError } from '../api/http';
import { useOrg } from '../org/useOrg';
import { getMyEmployee } from '../api/employees';
import type { Employee } from '../api/employees';
import { formatDate, statusLabels } from '../utils/format';
import './MyProfilePage.css';

type State = { loading: boolean; employee: Employee | null; error: string | null };

const genderLabels = { MALE: 'Nam', FEMALE: 'Nữ', OTHER: 'Khác' } as const;

export default function MyProfilePage() {
  const [state, setState] = useState<State>({ loading: true, employee: null, error: null });
  const { current: currentOrg, loading: orgLoading } = useOrg();
  const orgId = currentOrg?.id ?? null;

  useEffect(() => {
    if (orgLoading || !orgId) return;
    let cancelled = false;

    getMyEmployee()
      .then((employee) => {
        if (!cancelled) setState({ loading: false, employee, error: null });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message = err instanceof ApiError ? err.message : 'Đã xảy ra lỗi không xác định.';
        setState({ loading: false, employee: null, error: message });
      });

    return () => {
      cancelled = true;
    };
  }, [orgId, orgLoading]);

  const { loading, employee, error } = state;

  return (
    <div>
      <div className="page-header">
        <h1>Hồ sơ của tôi</h1>
        <p>Thông tin nhân sự gắn với tài khoản của bạn</p>
      </div>

      {loading && <div className="empty-state">Đang tải...</div>}

      {!loading && error && (
        <div className="empty-state empty-state--error" role="alert">
          <h2>Không tải được hồ sơ</h2>
          <p>{error}</p>
        </div>
      )}

      {!loading && !error && !employee && (
        <div className="empty-state">
          <h2>Tài khoản chưa liên kết hồ sơ nhân viên</h2>
          <p>Hãy liên hệ bộ phận nhân sự nếu bạn cần được liên kết hồ sơ.</p>
        </div>
      )}

      {!loading && !error && employee && (
        <div className="profile-card">
          <div className="profile-head">
            <span className="profile-avatar" aria-hidden="true">
              {employee.fullName.charAt(0).toUpperCase()}
            </span>
            <div>
              <div className="profile-name">{employee.fullName}</div>
              <span className={`status-badge status-badge--${employee.status.toLowerCase()}`}>
                {statusLabels[employee.status]}
              </span>
            </div>
          </div>

          <dl className="profile-grid">
            <div>
              <dt>Mã nhân viên</dt>
              <dd>{employee.employeeCode}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{employee.email}</dd>
            </div>
            <div>
              <dt>Số điện thoại</dt>
              <dd>{employee.phone ?? '—'}</dd>
            </div>
            <div>
              <dt>Ngày sinh</dt>
              <dd>{formatDate(employee.dateOfBirth)}</dd>
            </div>
            <div>
              <dt>Giới tính</dt>
              <dd>{employee.gender ? genderLabels[employee.gender] : '—'}</dd>
            </div>
            <div>
              <dt>Ngày vào làm</dt>
              <dd>{formatDate(employee.hireDate)}</dd>
            </div>
            <div>
              <dt>Phòng ban</dt>
              <dd>{employee.department?.name ?? '—'}</dd>
            </div>
            <div>
              <dt>Chức vụ</dt>
              <dd>{employee.position?.title ?? '—'}</dd>
            </div>
            <div>
              <dt>Quản lý trực tiếp</dt>
              <dd>{employee.manager?.fullName ?? '—'}</dd>
            </div>
            <div>
              <dt>Địa chỉ</dt>
              <dd>{employee.address ?? '—'}</dd>
            </div>
          </dl>
        </div>
      )}
    </div>
  );
}