import { Building2, CalendarOff, UserCheck, Users } from 'lucide-react';
import { useAuth } from '../auth/useAuth';

const stats = [
  { label: 'Tổng nhân viên', icon: Users },
  { label: 'Đang làm việc', icon: UserCheck },
  { label: 'Nghỉ phép hôm nay', icon: CalendarOff },
  { label: 'Phòng ban', icon: Building2 },
];

export default function DashboardPage() {
  const { user } = useAuth();

  return (
    <div>
      <div className="page-header">
        <h1>Tổng quan</h1>
        <p>Xin chào, {user?.email}</p>
      </div>

      <div className="stat-grid">
        {stats.map(({ label, icon: Icon }) => (
          <div key={label} className="stat-card">
            <span className="stat-icon">
              <Icon size={20} />
            </span>
            <div>
              <div className="stat-label">{label}</div>
              <div className="stat-value">—</div>
            </div>
          </div>
        ))}
      </div>

      {/* Trạng thái trống (empty state): báo rõ vì sao chưa có dữ liệu */}
      <div className="empty-state">
        <h2>Chưa có dữ liệu</h2>
        <p>Số liệu thống kê sẽ hiển thị khi module Nhân viên được hoàn thành.</p>
      </div>
    </div>
  );
}