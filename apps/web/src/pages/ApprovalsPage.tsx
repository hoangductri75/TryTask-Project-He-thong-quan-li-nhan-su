import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import { isAbortError } from '../api/http';
import { decideLeave, getLeaveReport, listApprovals } from '../api/leave';
import { useOrg } from '../org/useOrg';
import ReportButtons from '../components/ReportButtons';
import type { LeaveRequest, LeaveStatus } from '../api/leave';
import { formatDate } from '../utils/format';
import { formatRange, leaveErrorText, leaveStatusLabels, leaveTypeLabels } from '../utils/leaveLabels';
import '../components/EmployeeFormModal.css';
import PersonLink from '../components/PersonLink';
import WfhApprovals from '../components/WfhApprovals';
import './LeavePage.css';
import './AttendancePage.css';

type Tab = Extract<LeaveStatus, 'PENDING' | 'APPROVED' | 'REJECTED'>;

const tabs: { key: Tab; label: string }[] = [
  { key: 'PENDING', label: 'Chờ duyệt' },
  { key: 'APPROVED', label: 'Đã duyệt' },
  { key: 'REJECTED', label: 'Từ chối' },
];

type Loaded = { key: string; requests: LeaveRequest[]; error: string | null };

// ===== Hộp thoại nhập lý do từ chối =====
function RejectModal(props: {
  request: LeaveRequest;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const { request, onClose, onDone } = props;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const closeDialog = () => dialogRef.current?.close();

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (note.trim().length < 3) {
      setError('Vui lòng nhập lý do từ chối (ít nhất 3 ký tự).');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await decideLeave(request.id, 'REJECTED', note.trim());
      onDone(`Đã từ chối yêu cầu của ${request.employee.fullName}.`);
    } catch (err) {
      setError(leaveErrorText(err));
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="modal modal--small"
      aria-labelledby="reject-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) closeDialog();
      }}
    >
      <form className="modal-card" onSubmit={handleSubmit} noValidate>
        <div className="modal-header">
          <h2 id="reject-title">Từ chối yêu cầu nghỉ</h2>
          <button type="button" className="icon-btn" aria-label="Đóng" onClick={closeDialog}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {error && (
            <div className="alert-error" role="alert">
              {error}
            </div>
          )}

          <p>
            <PersonLink id={request.employee.id}>
              <strong>{request.employee.fullName}</strong>
            </PersonLink>{' '}
            · {leaveTypeLabels[request.type]} ·{' '}
            {formatRange(request.startDate, request.endDate)} ({request.days} ngày)
          </p>

          <div className="field">
            <label htmlFor="reject-note">
              Lý do từ chối <span className="req">*</span>
            </label>
            <textarea
              id="reject-note"
              value={note}
              maxLength={500}
              onChange={(e) => setNote(e.target.value)}
              disabled={saving}
            />
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-outline" onClick={closeDialog} disabled={saving}>
            Hủy
          </button>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Đang xử lý...' : 'Từ chối'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function LeaveReport() {
  const { current } = useOrg();
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  return (
    <div className="report-section">
      <strong>Báo cáo nghỉ phép theo tháng</strong>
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
          const data = await getLeaveReport(month);
          return {
            title: `Báo cáo nghỉ phép tháng ${month.slice(5)}/${month.slice(0, 4)}`,
            subtitle: current?.name,
            fileBase: `nghi-phep-${month}`,
            headers: ['Mã NV', 'Họ tên', 'Phòng ban', 'Loại nghỉ', 'Từ ngày', 'Đến ngày', 'Số ngày', 'Trạng thái', 'Lý do'],
            rows: data.requests.map((r) => [
              r.employee.employeeCode,
              r.employee.fullName,
              r.employee.department ?? '',
              leaveTypeLabels[r.type],
              formatDate(r.startDate),
              formatDate(r.endDate),
              r.days,
              leaveStatusLabels[r.status],
              r.reason ?? '',
            ]),
          };
        }}
      />
    </div>
  );
}

export default function ApprovalsPage() {
  const [tab, setTab] = useState<Tab>('PENDING');
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<Loaded | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<LeaveRequest | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const key = `${tab}|${reload}`;
  const loading = result?.key !== key;

  useEffect(() => {
    const controller = new AbortController();

    listApprovals(tab, controller.signal)
      .then((requests) => setResult({ key, requests, error: null }))
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setResult({ key, requests: [], error: leaveErrorText(err) });
      });

    return () => controller.abort();
  }, [key, tab]);

  // Thông báo thành công tự tắt sau 4 giây
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  const approve = async (r: LeaveRequest) => {
    setBusyId(r.id);
    setActionError(null);
    try {
      await decideLeave(r.id, 'APPROVED', null);
      setNotice(`Đã duyệt yêu cầu của ${r.employee.fullName}.`);
    } catch (err) {
      setActionError(leaveErrorText(err));
    } finally {
      setBusyId(null);
      setReload((c) => c + 1); // tải lại để danh sách luôn đúng, kể cả khi đã có người xử lý trước
    }
  };

  const handleRejected = (message: string) => {
    setRejecting(null);
    setNotice(message);
    setReload((c) => c + 1);
  };

  const requests = result?.requests ?? [];
  const errorMessage = !loading ? (result?.error ?? null) : null;

  return (
    <div>
      <div className="page-header">
        <h1>Phê duyệt</h1>
        <p>Các yêu cầu nghỉ phép đang chờ bạn xử lý</p>
      </div>

      <LeaveReport />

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

      <div className="tabs" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            className={`tab ${tab === t.key ? 'tab--active' : ''}`}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {result === null && <div className="empty-state">Đang tải...</div>}

      {errorMessage && (
        <div className="empty-state empty-state--error" role="alert">
          <h2>Không tải được danh sách</h2>
          <p>{errorMessage}</p>
          <button className="btn-outline state-action" onClick={() => setReload((c) => c + 1)}>
            Thử lại
          </button>
        </div>
      )}

      {!errorMessage && result && requests.length === 0 && !loading && (
        <div className="empty-state">
          <h2>{tab === 'PENDING' ? 'Không có yêu cầu nào đang chờ duyệt' : 'Chưa có yêu cầu nào'}</h2>
          {tab === 'PENDING' && <p>Khi nhân viên gửi yêu cầu nghỉ, chúng sẽ hiện ở đây.</p>}
        </div>
      )}

      {!errorMessage && requests.length > 0 && (
        <div className={`table-wrap ${loading ? 'is-loading' : ''}`} aria-busy={loading}>
          <table className="table">
            <thead>
              <tr>
                <th>Nhân viên</th>
                <th>Loại nghỉ</th>
                <th>Thời gian</th>
                <th>Số ngày</th>
                <th>Lý do</th>
                <th>{tab === 'PENDING' ? 'Gửi lúc' : 'Xử lý'}</th>
                <th>
                  <span className="sr-only">Thao tác</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {requests.map((r) => (
                <tr key={r.id}>
                  <td>
                    <div className="cell-name">{r.employee.fullName}</div>
                    <div className="cell-sub">
                      {r.employee.employeeCode} · {r.employee.department ?? '—'}
                    </div>
                  </td>
                  <td>{leaveTypeLabels[r.type]}</td>
                  <td>{formatRange(r.startDate, r.endDate)}</td>
                  <td>{r.days}</td>
                  <td className="cell-wrap">{r.reason ?? '—'}</td>
                  <td className="cell-wrap">
                    {tab === 'PENDING' ? (
                      formatDate(r.createdAt.slice(0, 10))
                    ) : (
                      <>
                        <span className={`status-badge status-badge--${r.status.toLowerCase()}`}>
                          {leaveStatusLabels[r.status]}
                        </span>
                        <div className="cell-sub">{r.decidedBy ?? '—'}</div>
                        {r.decisionNote && <div>{r.decisionNote}</div>}
                      </>
                    )}
                  </td>
                  <td>
                    {r.status === 'PENDING' && (
                      <div className="row-actions">
                        <button
                          className="btn-primary btn-small"
                          style={{ width: 'auto' }}
                          onClick={() => approve(r)}
                          disabled={busyId === r.id}
                        >
                          Duyệt
                        </button>
                        <button
                          className="btn-outline btn-small btn-danger"
                          onClick={() => setRejecting(r)}
                          disabled={busyId === r.id}
                        >
                          Từ chối
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {rejecting && (
        <RejectModal
          request={rejecting}
          onClose={() => setRejecting(null)}
          onDone={handleRejected}
        />
      )}
      <WfhApprovals />
    </div>
  );
}