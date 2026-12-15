import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { SlidersHorizontal } from 'lucide-react';
import { ApiError, isAbortError } from '../api/http';
import { getAttendanceReport, getDaily } from '../api/attendance';
import AttendancePhotoLink from '../components/AttendancePhotoLink';
import ReportButtons from '../components/ReportButtons';
import { useOrg } from '../org/useOrg';
import type { DailyResponse } from '../api/attendance';
import { formatMinutes, formatTime } from '../utils/format';
import './AttendancePage.css';

// Kết quả một lần gọi API, gắn kèm "key" để biết nó thuộc yêu cầu nào
type Loaded<T> = { key: string; data: T | null; error: string | null };

// Đổi câu báo lỗi của Backend sang tiếng Việt có dấu
const serverTexts: Record<string, string> = {
  'Ban da vao ca hom nay': 'Bạn đã vào ca hôm nay.',
  'Ban chua vao ca hom nay': 'Bạn chưa vào ca hôm nay.',
  'Ban da ra ca hom nay': 'Bạn đã ra ca hôm nay.',
  'Nhan vien khong o trang thai lam viec': 'Hồ sơ của bạn không ở trạng thái đang làm việc.',
};

function errorText(err: unknown): string {
  if (err instanceof ApiError) return serverTexts[err.serverMessage ?? ''] ?? err.message;
  return 'Đã xảy ra lỗi không xác định.';
}

// ===== Báo cáo chấm công theo tháng: xuất Excel hoặc PDF =====
function MonthlyReport() {
  const { current } = useOrg();
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  return (
    <div className="report-section">
      <strong>Báo cáo chấm công theo tháng</strong>
      <input
        className="input input--auto"
        type="month"
        aria-label="Chọn tháng"
        value={month}
        onChange={(e) => setMonth(e.target.value)}
      />
      <ReportButtons
        disabled={!month}
        load={async () => {
          const data = await getAttendanceReport(month);
          return {
            title: `Báo cáo chấm công tháng ${month.slice(5)}/${month.slice(0, 4)}`,
            subtitle: current?.name,
            fileBase: `cham-cong-${month}`,
            headers: ['Mã NV', 'Họ tên', 'Phòng ban', 'Số ngày công', 'Tổng giờ làm', 'Số ngày chưa ra ca', 'Số ngày làm tại nhà'],
            rows: data.items.map((i) => [
              i.employeeCode,
              i.fullName,
              i.department ?? '',
              i.daysWorked,
              Math.round((i.totalMinutes / 60) * 100) / 100,
              i.missingCheckout,
              i.wfhDays,
            ]),
          };
        }}
      />
    </div>
  );
}

// ===== Bảng chấm công của nhân viên theo ngày (quản lý, nhân sự, kế toán) =====
function DailySection() {
  const [date, setDate] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<Loaded<DailyResponse> | null>(null);

  const requestKey = `${date ?? ''}|${reload}`;
  const loading = result?.key !== requestKey;

  useEffect(() => {
    const controller = new AbortController();

    getDaily(date ?? undefined, controller.signal)
      .then((data) => setResult({ key: requestKey, data, error: null }))
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setResult({ key: requestKey, data: null, error: errorText(err) });
      });

    return () => controller.abort();
  }, [requestKey, date]);

  const data = result?.data ?? null;

  return (
    <section className="section">
      <div className="section-head">
        <h2 className="section-title">Bảng chấm công theo ngày</h2>
        <div className="today-actions">
          <input
            className="input input--auto"
            type="date"
            aria-label="Chọn ngày"
            value={date ?? data?.date ?? ''}
            onChange={(e) => setDate(e.target.value === '' ? null : e.target.value)}
          />
          <button className="btn-outline" onClick={() => setReload((c) => c + 1)} disabled={loading}>
            Làm mới
          </button>
        </div>
      </div>

      {result === null && <div className="empty-state">Đang tải...</div>}

      {result?.error && !loading && (
        <div className="empty-state empty-state--error" role="alert">
          <h2>Không tải được bảng chấm công</h2>
          <p>{result.error}</p>
          <button className="btn-outline state-action" onClick={() => setReload((c) => c + 1)}>
            Thử lại
          </button>
        </div>
      )}

      {data && (
        <>
          <div className="chips">
            <span className="chip">Tổng: {data.summary.totalEmployees}</span>
            <span className="chip">Đã chấm công: {data.summary.present}</span>
            <span className="chip">Chưa chấm công: {data.summary.absent}</span>
          </div>

          {data.items.length === 0 ? (
            <div className="empty-state">Chưa có nhân viên nào đang làm việc.</div>
          ) : (
            <div className={`table-wrap ${loading ? 'is-loading' : ''}`} aria-busy={loading}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Mã NV</th>
                    <th>Nhân viên</th>
                    <th>Vào ca</th>
                    <th>Ra ca</th>
                    <th>Thời gian làm</th>
                    <th>Địa điểm / ảnh</th>
                    <th>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((item) => (
                    <tr key={item.employeeId}>
                      <td className="mono">{item.employeeCode}</td>
                      <td>
                        <div className="cell-name">{item.fullName}</div>
                        <div className="cell-sub">{item.department ?? '—'}</div>
                      </td>
                      <td>{formatTime(item.record?.checkInAt ?? null)}</td>
                      <td>{formatTime(item.record?.checkOutAt ?? null)}</td>
                      <td>{formatMinutes(item.record?.workedMinutes ?? null)}</td>
                      <td>
                        {item.record?.checkInPlace ?? ''}
                        <AttendancePhotoLink photoId={item.record?.checkInPhotoId ?? null} label="ảnh vào" />{' '}
                        <AttendancePhotoLink photoId={item.record?.checkOutPhotoId ?? null} label="ảnh ra" />
                      </td>
                      <td>
                        <span
                          className={`status-badge ${
                            item.record || item.wfh ? 'status-badge--active' : 'status-badge--resigned'
                          }`}
                        >
                          {item.record ? 'Đã chấm công' : item.wfh ? 'Làm tại nhà' : 'Chưa chấm công'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}

export default function AttendanceManagePage() {
  const { current } = useOrg();
  const canSettings =
    !!current?.isOwner ||
    ['attendance.view_team', 'attendance.view_all', 'employees.manage'].some((p) => current?.permissions.includes(p));
  return (
    <div>
      <div className="page-header-row" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
        <div className="page-header">
          <h1>Chấm công nhân viên</h1>
          <p>Theo dõi chấm công của nhân viên theo từng ngày</p>
        </div>
        {canSettings && (
          <Link to="/attendance/manage/settings" className="btn-outline att-settings-link">
            <SlidersHorizontal size={16} /> Cài đặt chấm công
          </Link>
        )}
      </div>

      <DailySection />
      <MonthlyReport />
    </div>
  );
}
