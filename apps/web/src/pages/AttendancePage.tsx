import { useEffect, useRef, useState } from 'react';
import { ApiError, isAbortError } from '../api/http';
import {
  cancelWfh,
  checkIn,
  checkOut,
  createWfh,
  getMonth,
  getToday,
  listMyWfh,
} from '../api/attendance';
import type { MonthResponse, Proof, TodayStatus, WfhRequest } from '../api/attendance';
import AttendancePhotoLink from '../components/AttendancePhotoLink';
import CameraCapture from '../components/CameraCapture';
import { GeoError, distanceM, geoErrorText, getPosition } from '../utils/geo';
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
  'Can chup anh de cham cong': 'Cần chụp ảnh để chấm công.',
  'Can bat vi tri de cham cong': 'Cần bật vị trí để chấm công.',
  'Tin hieu GPS qua yeu, hay ra cho thoang va thu lai': 'Tín hiệu GPS quá yếu, hãy ra nơi thoáng hơn và thử lại.',
  'Ban dang o ngoai khu vuc van phong': 'Bạn đang ở ngoài khu vực văn phòng nên chưa thể chấm công.',
  'Anh cham cong khong hop le': 'Ảnh chấm công không hợp lệ, hãy chụp lại.',
  'To chuc chua bat tinh nang lam viec tai nha': 'Tổ chức chưa bật tính năng làm việc tại nhà.',
  'Khoang thoi gian trung voi dang ky lam tai nha khac': 'Khoảng thời gian trùng với một đăng ký làm tại nhà khác.',
  'Khong the dang ky cho ngay da qua': 'Không thể đăng ký cho ngày đã qua.',
  'Moi lan dang ky toi da 31 ngay': 'Mỗi lần đăng ký tối đa 31 ngày.',
  'Ngay ket thuc phai sau hoac bang ngay bat dau': 'Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.',
  'Khong the huy dang ky nay': 'Không thể hủy đăng ký này.',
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
  const [capturing, setCapturing] = useState<'in' | 'out' | null>(null);
  const [geoNote, setGeoNote] = useState<string | null>(null);

  const pendingProof = useRef<Proof>({});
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

  // Vào/ra ca: lấy vị trí (nếu tổ chức yêu cầu) rồi chụp ảnh (nếu yêu cầu), sau đó gửi lên cùng lúc
  const startAction = async (kind: 'in' | 'out') => {
    const cfg = todayData?.settings;
    setActionError(null);
    setGeoNote(null);
    const proof: Proof = {};
    if (cfg?.requireLocation) {
      setActing(true);
      try {
        const pos = await getPosition();
        proof.lat = pos.lat;
        proof.lng = pos.lng;
        proof.accuracy = pos.accuracy;
        const offices = todayData?.offices ?? [];
        if (offices.length > 0) {
          const nearest = offices
            .map((o) => ({ o, d: distanceM(pos.lat, pos.lng, o.latitude, o.longitude) }))
            .sort((a, b) => a.d - b.d)[0];
          if (nearest.d > nearest.o.radiusM) {
            setActionError(
              `Bạn đang cách "${nearest.o.name}" khoảng ${Math.round(nearest.d)} m, cần ở trong bán kính ${nearest.o.radiusM} m để chấm công.`,
            );
            setActing(false);
            return;
          }
          setGeoNote(`Đang ở ${nearest.o.name} (cách ${Math.round(nearest.d)} m).`);
        }
      } catch (err) {
        setActionError(err instanceof GeoError ? geoErrorText(err) : 'Không lấy được vị trí.');
        setActing(false);
        return;
      }
      setActing(false);
    }
    if (cfg?.requirePhoto) {
      pendingProof.current = proof;
      setCapturing(kind);
      return;
    }
    await act(() => (kind === 'in' ? checkIn(proof) : checkOut(proof)));
  };

  const onPhoto = async (photo: string) => {
    const kind = capturing;
    setCapturing(null);
    if (!kind) return;
    const proof = { ...pendingProof.current, photo };
    await act(() => (kind === 'in' ? checkIn(proof) : checkOut(proof)));
  };

  const todayLoading = today?.key !== todayKey;
  const monthLoading = monthResult?.key !== monthKey;
  const todayData = today?.data ?? null;
  const monthData = monthResult?.data ?? null;
  const record = todayData?.record ?? null;

  const wfhToday = !!todayData?.wfhToday && !record;
  let statusText = wfhToday ? 'Hôm nay bạn làm việc tại nhà (đã được duyệt), không cần chấm công.' : 'Bạn chưa vào ca hôm nay.';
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
              {!record && !wfhToday && (
                <button
                  className="btn-primary"
                  onClick={() => void startAction('in')}
                  disabled={acting || todayLoading}
                >
                  {acting ? 'Đang xử lý...' : 'Vào ca'}
                </button>
              )}
              {record && !record.checkOutAt && (
                <button
                  className="btn-primary"
                  onClick={() => void startAction('out')}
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
          {geoNote && !actionError && <div className="toast" role="status">{geoNote}</div>}

          {capturing && (
            <CameraCapture
              title={capturing === 'in' ? 'Chụp ảnh vào ca' : 'Chụp ảnh ra ca'}
              onCapture={(photo) => void onPhoto(photo)}
              onClose={() => setCapturing(null)}
            />
          )}

          {todayData.settings.allowWfh && <WfhSection />}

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
                      <th>Địa điểm / ảnh</th>
                    </tr>
                  </thead>
                  <tbody>
                    {monthData.records.map((r) => (
                      <tr key={r.id}>
                        <td>{formatDate(r.workDate)}</td>
                        <td>{formatTime(r.checkInAt)}</td>
                        <td>{formatTime(r.checkOutAt)}</td>
                        <td>{r.checkOutAt ? formatMinutes(r.workedMinutes) : 'Chưa ra ca'}</td>
                        <td>
                          {r.checkInPlace ?? ''}
                          <AttendancePhotoLink photoId={r.checkInPhotoId} label="ảnh vào" />{' '}
                          <AttendancePhotoLink photoId={r.checkOutPhotoId} label="ảnh ra" />
                        </td>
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

// ===== Đăng ký làm việc tại nhà (cần quản lý duyệt) =====
const wfhStatusText: Record<WfhRequest['status'], string> = {
  PENDING: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Bị từ chối',
  CANCELLED: 'Đã hủy',
};

function WfhSection() {
  const [items, setItems] = useState<WfhRequest[]>([]);
  const [reload, setReload] = useState(0);
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    listMyWfh(controller.signal)
      .then((r) => setItems(r.requests))
      .catch(() => undefined);
    return () => controller.abort();
  }, [reload]);

  const submit = async () => {
    if (!start) return setError('Hãy chọn ngày bắt đầu.');
    setBusy(true);
    setError(null);
    try {
      await createWfh({ startDate: start, endDate: end || start, reason: reason.trim() || undefined });
      setOpen(false);
      setStart('');
      setEnd('');
      setReason('');
      setReload((c) => c + 1);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (id: string) => {
    try {
      await cancelWfh(id);
      setReload((c) => c + 1);
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <div className="wfh-box">
      <div className="section-head">
        <h2 className="section-title">Làm việc tại nhà</h2>
        <button className="btn-outline" onClick={() => setOpen((v) => !v)}>
          {open ? 'Đóng' : 'Đăng ký làm tại nhà'}
        </button>
      </div>
      {open && (
        <div className="wfh-form">
          <label>
            Từ ngày
            <input className="input" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label>
            Đến ngày
            <input className="input" type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
          </label>
          <label className="wfh-wide">
            Lý do (không bắt buộc)
            <input className="input" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
          </label>
          <button className="btn-primary btn-primary--inline" onClick={() => void submit()} disabled={busy}>
            {busy ? 'Đang gửi...' : 'Gửi đăng ký'}
          </button>
        </div>
      )}
      {error && (
        <div className="alert-error" role="alert">
          {error}
        </div>
      )}
      {items.length > 0 && (
        <div className="table-wrap">
          <table className="table table--compact">
            <thead>
              <tr>
                <th>Thời gian</th>
                <th>Số ngày</th>
                <th>Trạng thái</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.id}>
                  <td>{r.startDate === r.endDate ? formatDate(r.startDate) : `${formatDate(r.startDate)} - ${formatDate(r.endDate)}`}</td>
                  <td>{r.days}</td>
                  <td>
                    {wfhStatusText[r.status]}
                    {r.status === 'REJECTED' && r.decisionNote ? ` (${r.decisionNote})` : ''}
                  </td>
                  <td>
                    {(r.status === 'PENDING' || r.status === 'APPROVED') && (
                      <button className="btn-outline" onClick={() => void cancel(r.id)}>
                        Hủy
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function AttendancePage() {
  return (
    <div>
      <div className="page-header">
        <h1>Chấm công</h1>
        <p>Vào ca, ra ca và theo dõi lịch sử chấm công của bạn</p>
      </div>

      <MySection />
    </div>
  );
}
