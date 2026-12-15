import { useEffect, useState } from 'react';
import { ApiError } from '../api/http';
import { decideWfh, listWfhApprovals } from '../api/attendance';
import type { WfhRequest } from '../api/attendance';
import { formatDate } from '../utils/format';
import PersonLink from './PersonLink';

type Tab = 'PENDING' | 'APPROVED' | 'REJECTED';
const tabs: { key: Tab; label: string }[] = [
  { key: 'PENDING', label: 'Chờ duyệt' },
  { key: 'APPROVED', label: 'Đã duyệt' },
  { key: 'REJECTED', label: 'Đã từ chối' },
];

const texts: Record<string, string> = {
  'Khong the tu duyet yeu cau cua chinh minh': 'Bạn không thể tự duyệt yêu cầu của chính mình.',
  'Yeu cau da duoc xu ly': 'Yêu cầu này đã được xử lý.',
  'Can nhap ly do tu choi': 'Hãy nhập lý do từ chối (ít nhất 3 ký tự).',
};

function msg(err: unknown): string {
  if (err instanceof ApiError) return texts[err.serverMessage ?? ''] ?? err.message;
  return 'Đã xảy ra lỗi không xác định.';
}

// Duyệt đăng ký làm việc tại nhà (nằm trong trang Phê duyệt)
export default function WfhApprovals() {
  const [tab, setTab] = useState<Tab>('PENDING');
  const [items, setItems] = useState<WfhRequest[]>([]);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<WfhRequest | null>(null);
  const [note, setNote] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    listWfhApprovals(tab, controller.signal)
      .then((r) => setItems(r.requests))
      .catch(() => undefined);
    return () => controller.abort();
  }, [tab, reload]);

  const decide = async (r: WfhRequest, decision: 'APPROVED' | 'REJECTED', n: string | null) => {
    setError(null);
    try {
      await decideWfh(r.id, decision, n);
      setRejecting(null);
      setNote('');
    } catch (err) {
      setError(msg(err));
    } finally {
      setReload((c) => c + 1);
    }
  };

  // Chỉ hiện khi có việc cần xử lý hoặc đang xem các tab khác
  if (tab === 'PENDING' && items.length === 0 && !error) {
    return (
      <section className="section">
        <div className="section-head">
          <h2 className="section-title">Làm việc tại nhà</h2>
          <div className="tabs" role="tablist">
            {tabs.map((t) => (
              <button key={t.key} role="tab" aria-selected={tab === t.key} className={`tab ${tab === t.key ? 'tab--active' : ''}`} onClick={() => setTab(t.key)}>
                {t.label}
              </button>
            ))}
          </div>
        </div>
        <div className="empty-state">Không có đăng ký nào đang chờ duyệt.</div>
      </section>
    );
  }

  return (
    <section className="section">
      <div className="section-head">
        <h2 className="section-title">Làm việc tại nhà</h2>
        <div className="tabs" role="tablist">
          {tabs.map((t) => (
            <button key={t.key} role="tab" aria-selected={tab === t.key} className={`tab ${tab === t.key ? 'tab--active' : ''}`} onClick={() => setTab(t.key)}>
              {t.label}
            </button>
          ))}
        </div>
      </div>
      {error && (
        <div className="alert-error" role="alert">
          {error}
        </div>
      )}
      {items.length === 0 ? (
        <div className="empty-state">Chưa có đăng ký nào.</div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Nhân viên</th>
                <th>Thời gian</th>
                <th>Số ngày</th>
                <th>Lý do</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.id}>
                  <td>
                    <PersonLink id={r.employee.id}>{r.employee.fullName}</PersonLink>
                    <div className="cell-sub">{r.employee.department ?? '—'}</div>
                  </td>
                  <td>{r.startDate === r.endDate ? formatDate(r.startDate) : `${formatDate(r.startDate)} - ${formatDate(r.endDate)}`}</td>
                  <td>{r.days}</td>
                  <td>{r.reason ?? '—'}{r.status === 'REJECTED' && r.decisionNote ? ` (Từ chối: ${r.decisionNote})` : ''}</td>
                  <td>
                    {r.status === 'PENDING' && (
                      <div className="today-actions">
                        <button className="btn-primary btn-primary--inline" onClick={() => void decide(r, 'APPROVED', null)}>
                          Duyệt
                        </button>
                        <button className="btn-outline" onClick={() => setRejecting(r)}>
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
        <div className="wfh-form" style={{ marginTop: 12 }}>
          <label className="wfh-wide">
            Lý do từ chối đăng ký của {rejecting.employee.fullName}
            <input className="input" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} autoFocus />
          </label>
          <button className="btn-outline" onClick={() => setRejecting(null)}>
            Hủy
          </button>
          <button className="btn-primary btn-primary--inline" onClick={() => void decide(rejecting, 'REJECTED', note.trim())}>
            Xác nhận từ chối
          </button>
        </div>
      )}
    </section>
  );
}
