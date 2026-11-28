import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { isAbortError } from '../api/http';
import { cancelLeave, getBalance, listMyRequests } from '../api/leave';
import type { LeaveBalance, LeaveRequest } from '../api/leave';
import LeaveRequestModal from '../components/LeaveRequestModal';
import { formatDate } from '../utils/format';
import { formatRange, leaveErrorText, leaveStatusLabels, leaveTypeLabels } from '../utils/leaveLabels';
import './LeavePage.css';

// Kết quả của một lần tải, gắn kèm "key" để biết nó thuộc yêu cầu nào
type Loaded = {
  key: string;
  linked: boolean; // tài khoản đã liên kết hồ sơ nhân viên chưa
  balance: LeaveBalance | null;
  requests: LeaveRequest[];
  error: string | null;
};

export default function LeavePage() {
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<Loaded | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [cancelingId, setCancelingId] = useState<string | null>(null);

  const key = String(reload);
  const loading = result?.key !== key;

  useEffect(() => {
    const controller = new AbortController();

    (async () => {
      try {
        const balance = await getBalance(controller.signal);
        if (!balance) {
          setResult({ key, linked: false, balance: null, requests: [], error: null });
          return;
        }
        const requests = await listMyRequests(controller.signal);
        setResult({ key, linked: true, balance, requests, error: null });
      } catch (err) {
        if (isAbortError(err)) return;
        setResult({ key, linked: true, balance: null, requests: [], error: leaveErrorText(err) });
      }
    })();

    return () => controller.abort();
  }, [key]);

  // Thông báo thành công tự tắt sau 4 giây
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  const handleCancel = async (r: LeaveRequest) => {
    if (!window.confirm('Bạn muốn hủy yêu cầu nghỉ này?')) return;
    setCancelingId(r.id);
    setActionError(null);
    try {
      await cancelLeave(r.id);
      setNotice('Đã hủy yêu cầu nghỉ.');
    } catch (err) {
      setActionError(leaveErrorText(err));
    } finally {
      setCancelingId(null);
      setReload((c) => c + 1); // tải lại để thấy trạng thái mới
    }
  };

  const handleSaved = (message: string) => {
    setShowForm(false);
    setNotice(message);
    setReload((c) => c + 1);
  };

  const balance = result?.balance ?? null;
  const requests = result?.requests ?? [];
  const errorMessage = !loading ? (result?.error ?? null) : null;

  return (
    <div>
      <div className="page-header-row">
        <div className="page-header">
          <h1>Nghỉ phép</h1>
          <p>Số ngày phép của bạn và các yêu cầu nghỉ</p>
        </div>
        <button
          className="btn-primary btn-primary--inline"
          onClick={() => setShowForm(true)}
          disabled={!balance}
        >
          <Plus size={16} aria-hidden="true" />
          Tạo yêu cầu
        </button>
      </div>

      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}

      {actionError && (
        <div className="alert-error" role="alert">
          {actionError}
        </div>
      )}

      {result === null && <div className="empty-state">Đang tải...</div>}

      {errorMessage && (
        <div className="empty-state empty-state--error" role="alert">
          <h2>Không tải được dữ liệu nghỉ phép</h2>
          <p>{errorMessage}</p>
          <button className="btn-outline state-action" onClick={() => setReload((c) => c + 1)}>
            Thử lại
          </button>
        </div>
      )}

      {!errorMessage && result && !result.linked && (
        <div className="empty-state">
          <h2>Tài khoản chưa liên kết hồ sơ nhân viên</h2>
          <p>Hãy liên hệ bộ phận nhân sự để được liên kết hồ sơ trước khi xin nghỉ.</p>
        </div>
      )}

      {!errorMessage && balance && (
        <>
          <div className="balance-grid">
            <div className="balance-card">
              <div className="balance-label">Phép năm {balance.year}</div>
              <div className="balance-value">
                {balance.entitlement}
                <span className="balance-unit">ngày</span>
              </div>
            </div>
            <div className="balance-card">
              <div className="balance-label">Đã dùng</div>
              <div className="balance-value">
                {balance.used}
                <span className="balance-unit">ngày</span>
              </div>
            </div>
            <div className="balance-card">
              <div className="balance-label">Chờ duyệt</div>
              <div className="balance-value">
                {balance.pending}
                <span className="balance-unit">ngày</span>
              </div>
            </div>
            <div className="balance-card">
              <div className="balance-label">Còn lại</div>
              <div className="balance-value balance-value--highlight">
                {balance.remaining}
                <span className="balance-unit">ngày</span>
              </div>
            </div>
          </div>

          {requests.length === 0 ? (
            <div className="empty-state">
              <h2>Bạn chưa có yêu cầu nghỉ nào</h2>
              <p>Bấm "Tạo yêu cầu" để gửi đơn nghỉ đầu tiên.</p>
            </div>
          ) : (
            <div className={`table-wrap ${loading ? 'is-loading' : ''}`} aria-busy={loading}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Loại nghỉ</th>
                    <th>Thời gian</th>
                    <th>Số ngày</th>
                    <th>Lý do</th>
                    <th>Trạng thái</th>
                    <th>Xử lý</th>
                    <th>
                      <span className="sr-only">Thao tác</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {requests.map((r) => (
                    <tr key={r.id}>
                      <td>{leaveTypeLabels[r.type]}</td>
                      <td>{formatRange(r.startDate, r.endDate)}</td>
                      <td>{r.days}</td>
                      <td className="cell-wrap">{r.reason ?? '—'}</td>
                      <td>
                        <span className={`status-badge status-badge--${r.status.toLowerCase()}`}>
                          {leaveStatusLabels[r.status]}
                        </span>
                      </td>
                      <td className="cell-wrap">
                        {r.decidedAt ? (
                          <>
                            <div className="cell-sub">{formatDate(r.decidedAt.slice(0, 10))}</div>
                            {r.decisionNote && <div>{r.decisionNote}</div>}
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        {r.status === 'PENDING' && (
                          <button
                            className="btn-outline btn-small btn-danger"
                            onClick={() => handleCancel(r)}
                            disabled={cancelingId === r.id}
                          >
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
        </>
      )}

      {showForm && balance && (
        <LeaveRequestModal
          remaining={balance.remaining}
          onClose={() => setShowForm(false)}
          onSaved={handleSaved}
        />
      )}
    </div>
  );
}