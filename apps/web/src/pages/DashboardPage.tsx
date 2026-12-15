import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import {
  Building2,
  CalendarCheck,
  CalendarOff,
  ClipboardCheck,
  Clock,
  User,
  UserCheck,
  Users,
} from 'lucide-react';
import { ApiError, isAbortError } from '../api/http';
import { getDashboardStats } from '../api/dashboard';
import type { DashboardStats } from '../api/dashboard';
import { useAuth } from '../auth/useAuth';
import { useOrg } from '../org/useOrg';
import { getMyEmployee } from '../api/employees';
import type { Employee } from '../api/employees';
import Avatar from '../components/Avatar';
import NoOrgPanel from '../components/NoOrgPanel';
import './DashboardPage.css';

type Loaded = { key: string; data: DashboardStats | null; error: string | null };

// Ô số liệu: bấm vào để chuyển tới trang tương ứng (nếu người dùng có quyền vào trang đó)
function StatCard({ to, icon, label, value }: { to: string | null; icon: ReactNode; label: string; value: number }) {
  const body = (
    <>
      <span className="stat-icon">{icon}</span>
      <div>
        <div className="stat-label">{label}</div>
        <div className="stat-value">{value}</div>
      </div>
    </>
  );
  return to ? (
    <Link to={to} className="stat-card stat-card--link">
      {body}
    </Link>
  ) : (
    <div className="stat-card">{body}</div>
  );
}

// ===== Dành cho Quản lý, HR, ADMIN: số liệu thống kê =====
function StatsView() {
  const { current } = useOrg();
  const can = (...perms: string[]) => perms.some((p) => current?.permissions.includes(p));
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<Loaded | null>(null);

  const key = String(reload);
  const loading = result?.key !== key;

  useEffect(() => {
    const controller = new AbortController();

    getDashboardStats(controller.signal)
      .then((data) => setResult({ key, data, error: null }))
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        const message = err instanceof ApiError ? err.message : 'Đã xảy ra lỗi không xác định.';
        setResult({ key, data: null, error: message });
      });

    return () => controller.abort();
  }, [key]);

  const data = result?.data ?? null;
  const errorMessage = !loading ? (result?.error ?? null) : null;

  if (errorMessage) {
    return (
      <div className="empty-state empty-state--error" role="alert">
        <h2>Không tải được số liệu</h2>
        <p>{errorMessage}</p>
        <button className="btn-outline state-action" onClick={() => setReload((c) => c + 1)}>
          Thử lại
        </button>
      </div>
    );
  }

  if (!data) {
    return <div className="empty-state">Đang tải số liệu...</div>;
  }

  const isTeam = data.scope === 'TEAM';
  const maxCount = Math.max(1, ...data.byDepartment.map((d) => d.count));

  return (
    <>
      <div className="stat-grid">
        <StatCard
          to={can('employees.view_all', 'employees.manage') ? '/employees' : null}
          icon={<Users size={20} />}
          label={isTeam ? 'Nhân viên trong nhóm' : 'Tổng nhân viên'}
          value={data.totalEmployees}
        />
        <StatCard
          to={can('employees.view_all', 'employees.manage') ? '/employees?status=ACTIVE' : null}
          icon={<UserCheck size={20} />}
          label="Đang làm việc"
          value={data.activeEmployees}
        />
        <StatCard
          to={can('leave.approve_team', 'leave.approve_all') ? '/approvals' : null}
          icon={<CalendarOff size={20} />}
          label="Nghỉ phép hôm nay"
          value={data.onLeaveToday}
        />
        <StatCard
          to={
            can('attendance.view_team', 'attendance.view_all', 'employees.view_all', 'employees.manage')
              ? '/attendance/manage'
              : null
          }
          icon={<Clock size={20} />}
          label="Đã chấm công hôm nay"
          value={data.checkedInToday}
        />
        <StatCard
          to={can('leave.approve_team', 'leave.approve_all') ? '/approvals' : null}
          icon={<ClipboardCheck size={20} />}
          label="Chờ phê duyệt"
          value={data.pendingApprovals}
        />
        {data.departmentCount !== null && (
          <StatCard
            to={can('departments.manage', 'employees.view_all', 'employees.manage') ? '/departments' : null}
            icon={<Building2 size={20} />}
            label="Phòng ban"
            value={data.departmentCount}
          />
        )}
      </div>

      {!isTeam && (
        <div className="panel">
          <h2>Nhân viên đang làm việc theo phòng ban</h2>
          {data.byDepartment.length === 0 ? (
            <div className="field-hint">Chưa có dữ liệu.</div>
          ) : (
            data.byDepartment.map((d) => (
              <Link
                key={d.id}
                to={can('employees.view_all', 'employees.manage') ? `/employees?department=${d.id}&status=ACTIVE` : '#'}
                className="bar-row bar-row--link"
              >
                <span>{d.name}</span>
                <div className="bar-track">
                  <div className="bar-fill" style={{ width: `${(d.count / maxCount) * 100}%` }} />
                </div>
                <span className="bar-count">{d.count}</span>
              </Link>
            ))
          )}
        </div>
      )}
    </>
  );
}

// ===== Dành cho nhân viên thường: lối tắt =====
function QuickLinks() {
  return (
    <div className="quick-links">
      <Link to="/attendance" className="stat-card stat-card--link">
        <span className="stat-icon">
          <Clock size={20} />
        </span>
        <div>
          <div className="stat-label">Chấm công</div>
          <div>Vào ca, ra ca</div>
        </div>
      </Link>
      <Link to="/leave" className="stat-card stat-card--link">
        <span className="stat-icon">
          <CalendarCheck size={20} />
        </span>
        <div>
          <div className="stat-label">Nghỉ phép</div>
          <div>Số dư và yêu cầu</div>
        </div>
      </Link>
      <Link to="/me" className="stat-card stat-card--link">
        <span className="stat-icon">
          <User size={20} />
        </span>
        <div>
          <div className="stat-label">Hồ sơ của tôi</div>
          <div>Thông tin nhân sự</div>
        </div>
      </Link>
    </div>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const { current, orgs, loading: orgLoading } = useOrg();
  const noOrg = !orgLoading && orgs.length === 0;
  const [me, setMe] = useState<Employee | null>(null);
useEffect(() => {
  if (!current) return;
  getMyEmployee()
    .then(setMe)
    .catch(() => setMe(null));
}, [current?.id]);
  const isStaff =
    !!current &&
    ['employees.view_all', 'employees.manage', 'leave.approve_team', 'leave.approve_all'].some((p) =>
      current.permissions.includes(p),
    );

  return (
    <div>
            <div className="page-header">
        <h1>TỔNG QUAN</h1>
        <p>Tổ chức: {current?.name ?? 'Chưa tham gia tổ chức nào'}</p>
      </div>

      <div className="dash-greeting">
        <Link to="/me" aria-label="Hồ sơ của tôi" className="person-link">
          <Avatar name={me?.fullName ?? user?.email ?? '?'} url={me?.avatarUrl} size={64} />
        </Link>
        <div>
          <Link to="/me" className="person-link dash-hello">
            Xin chào{me ? `, ${me.fullName}` : ''}!
          </Link>
          <div className="dash-role">{me?.position?.title ?? current?.roleName ?? 'Chưa thuộc tổ chức'}</div>
        </div>
      </div>

      {noOrg ? <NoOrgPanel showHead={false} /> : isStaff ? <StatsView /> : <QuickLinks />}
    </div>
  );
}