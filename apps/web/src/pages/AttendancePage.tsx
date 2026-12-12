import { useEffect, useState } from 'react';
import { ApiError, isAbortError } from '../api/http';
import { checkIn, checkOut, getDaily, getMonth, getToday } from '../api/attendance';
import type { DailyResponse, MonthResponse, TodayStatus } from '../api/attendance';
import { useOrg } from '../org/useOrg';
import { formatDate, formatMinutes, formatTime } from '../utils/format';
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

// ===== Phần của chính mình: vào ca, ra ca, lịch sử tháng =====
function MySection() {
  const [month, setMonth] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [today, setToday] = useState<Loaded<TodayStatus | null> | null>(null);
  const [monthResult, setMonthResult] = useState<Loaded<MonthResponse> | null>(null);
  const [acting, setActing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const todayKey = String(reload);
  const monthKey = `${month ?? ''}|${reload}`;

  // Trạng thái hôm nay
  useEffect(() => {
    const controller = new AbortController();

    getToday(controller.signal)
      .then((data) => setToday({ key: todayKey, data, error: null }))
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setToday({ key: todayKey, data: null, error: errorText(err) });
      });

    return () => controller.abort();
  }, [todayKey]);

  // Lịch sử theo tháng
  useEffect(() => {
    const controller = new AbortController();

    getMonth(month ?? undefined, controller.signal)
      .then((data) => setMonthResult({ key: monthKey, data, error: null }))
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setMonthResult({ key: monthKey, data: null, error: errorText(err) });
      });

    return () => controller.abort();
  }, [monthKey, month]);

  const act = async (action: () => Promise<unknown>) => {
    setActing(true);
    setActionError(null);
    try {
      await action();
      setReload((c) => c + 1); // tải lại để thấy trạng thái mới
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setActing(false);
    }
  };

  const todayLoading = today?.key !== todayKey;
  const monthLoading = monthResult?.key !== monthKey;
  const todayData = today?.data ?? null;
  const monthData = monthResult?.data ?? null;
  const record = todayData?.record ?? null;

  let statusText = 'Bạn chưa vào ca hôm nay.';
  if (record && !record.checkOutAt) {
    statusText = `Bạn đã vào ca lúc ${formatTime(record.checkInAt)}.`;
  }
  if (record?.checkOutAt) {
    statusText = `Đã ra ca lúc ${formatTime(record.checkOutAt)} · làm ${formatMinutes(record.workedMinutes)}.`;
  }

  return (
    <section className="section">
      <div className="section-head">
        <h2 className="section-title">Hôm nay</h2>
      </div>

      {today === null && <div className="empty-state">Đang tải...</div>}

      {today?.error && !todayLoading && (
        <div className="empty-state empty-state--error" role="alert">
          <h2>Không tải được dữ liệu chấm công</h2>
          <p>{today.error}</p>
          <button className="btn-outline state-action" onClick={() => setReload((c) => c + 1)}>
            Thử lại
          </button>
        </div>
      )}

      {today && !today.error && todayData === null && (
        <div className="empty-state">
          <h2>Tài khoản chưa liên kết hồ sơ nhân viên</h2>
          <p>Hãy liên hệ bộ phận nhân sự để được liên kết hồ sơ trước khi chấm công.</p>
        </div>
      )}

      {todayData && (
        <>
          <div className="today-card">
            <div>
              <div className="today-date">Ngày {formatDate(todayData.today)}</div>
              <div className="today-status">{statusText}</div>
            </div>

            <div className="today-actions">
              {!record && (
                <button
                  className="btn-primary"
                  onClick={() => act(checkIn)}
                  disabled={acting || todayLoading}
                >
                  {acting ? 'Đang xử lý...' : 'Vào ca'}
                </button>
              )}
              {record && !record.checkOutAt && (
                <button
                  className="btn-primary"
                  onClick={() => act(checkOut)}
                  disabled={acting || todayLoading}
                >
                  {acting ? 'Đang xử lý...' : 'Ra ca'}
                </button>
              )}
            </div>
          </div>

          {actionError && (
            <div className="alert-error action-error" role="alert">
              {actionError}
            </div>
          )}

          <div className="section-head" style={{ marginTop: 24 }}>
            <h2 className="section-title">Lịch sử chấm công của tôi</h2>
            <input
              className="input input--auto"
              type="month"
              aria-label="Chọn tháng"
              value={month ?? monthData?.month ?? ''}
              onChange={(e) => setMonth(e.target.value === '' ? null : e.target.value)}
            />
          </div>

          {monthResult?.error && !monthLoading && (
            <div className="empty-state empty-state--error" role="alert">
              {monthResult.error}
            </div>
          )}

          {monthData && monthData.records.length === 0 && !monthLoading && (
            <div className="empty-state">Chưa có dữ liệu chấm công trong tháng này.</div>
          )}

          {monthData && monthData.records.length > 0 && (
            <>
              <div className={`table-wrap ${monthLoading ? 'is-loading' : ''}`} aria-busy={monthLoading}>
                <table className="table table--compact">
                  <thead>
                    <tr>
                      <th>Ngày</th>
                      <th>Vào ca</th>
                      <th>Ra ca</th>
                      <th>Thời gian làm</th>
                    </tr>
                  </thead>
                  <tbody>
                    {monthData.records.map((r) => (
                      <tr key={r.id}>
                        <td>{formatDate(r.workDate)}</td>
                        <td>{formatTime(r.checkInAt)}</td>
                        <td>{formatTime(r.checkOutAt)}</td>
                        <td>{r.checkOutAt ? formatMinutes(r.workedMinutes) : 'Chưa ra ca'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="month-summary">
                Số ngày có chấm công: {monthData.summary.daysWorked} · Tổng thời gian:{' '}
                {formatMinutes(monthData.summary.totalMinutes)}
              </p>
            </>
          )}
        </>
      )}
    </section>
  );
}

// ===== Bảng chấm công toàn công ty theo ngày (chỉ ADMIN, HR) =====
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
                        <span
                          className={`status-badge ${
                            item.record ? 'status-badge--active' : 'status-badge--resigned'
                          }`}
                        >
                          {item.record ? 'Đã chấm công' : 'Chưa chấm công'}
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

export default function AttendancePage() {
  const { current } = useOrg();
  const canViewAll =
    !!current &&
    (current.permissions.includes('employees.view_all') || current.permissions.includes('employees.manage'));

  return (
    <div>
      <div className="page-header">
        <h1>Chấm công</h1>
        <p>Vào ca, ra ca và theo dõi lịch sử chấm công</p>
      </div>

      <MySection />
      {canViewAll && <DailySection />}
    </div>
  );
}