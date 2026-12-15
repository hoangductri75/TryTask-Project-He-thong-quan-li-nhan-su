import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { ApiError, isAbortError } from '../api/http';
import { clearAuditToken, getAuditPinStatus, hasAuditToken, listAdminAuditLogs, listAuditLogs } from '../api/audit';
import type { AuditLogResponse } from '../api/audit';
import AuditPinGate from '../components/AuditPinGate';
import { useOrg } from '../org/useOrg';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { actionLabels } from '../utils/auditLabels';
import './EmployeesPage.css';

const PAGE_SIZE = 20;

type Result = { key: string; data: AuditLogResponse | null; error: string | null };

// Hiển thị giờ Việt Nam: 28/11/2026 17:05:09
function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour12: false,
  });
}

// scope="org": nhật ký của tổ chức đang chọn (chủ sở hữu); scope="platform": toàn hệ thống (chủ ứng dụng)
function AuditLogList({ platform, onLocked, onChangePin }: { platform: boolean; onLocked: () => void; onChangePin: () => void }) {
  const [action, setAction] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<Result | null>(null);

  const debouncedSearch = useDebouncedValue(search.trim(), 400);
  const requestKey = JSON.stringify([action, debouncedSearch, page, reload]);
  const loading = result?.key !== requestKey;

  useEffect(() => {
    const controller = new AbortController();

    (platform ? listAdminAuditLogs : listAuditLogs)(
      { action: action || undefined, search: debouncedSearch || undefined, page, pageSize: PAGE_SIZE },
      controller.signal,
    )
      .then((data) => setResult({ key: requestKey, data, error: null }))
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        if (err instanceof ApiError && err.serverMessage === 'Can nhap ma PIN de xem nhat ky') {
          clearAuditToken();
          onLocked();
          return;
        }
        const message = err instanceof ApiError ? err.message : 'Đã xảy ra lỗi không xác định.';
        setResult({ key: requestKey, data: null, error: message });
      });

    return () => controller.abort();
  }, [requestKey, action, debouncedSearch, page, platform, onLocked]);

  const data = result?.data ?? null;
  const errorMessage = !loading ? (result?.error ?? null) : null;
  const isEmpty = data !== null && data.items.length === 0;

  return (
    <div>
      <div className="page-header">
        {!platform && (
          <button type="button" className="btn-outline" style={{ float: 'right' }} onClick={onChangePin}>
            Đổi mã PIN
          </button>
        )}
        <h1>Nhật ký thao tác</h1>
        <p>
          {platform
            ? 'Lịch sử thao tác của toàn hệ thống, mọi tổ chức (chỉ đọc)'
            : 'Lịch sử thao tác trong tổ chức của bạn, chỉ chủ sở hữu xem được (chỉ đọc)'}
        </p>
      </div>

      <div className="toolbar">
        <div className="search-box">
          <Search size={16} aria-hidden="true" />
          <input
            className="input"
            type="search"
            placeholder="Tìm theo email người thực hiện"
            aria-label="Tìm theo email người thực hiện"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>

        <select
          className="select"
          aria-label="Lọc theo hành động"
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Mọi hành động</option>
          {Object.entries(actionLabels).map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </select>
      </div>

      {errorMessage && (
        <div className="empty-state empty-state--error" role="alert">
          <h2>Không tải được nhật ký</h2>
          <p>{errorMessage}</p>
          <button className="btn-outline state-action" onClick={() => setReload((c) => c + 1)}>
            Thử lại
          </button>
        </div>
      )}

      {!errorMessage && data === null && <div className="empty-state">Đang tải nhật ký...</div>}

      {!errorMessage && isEmpty && !loading && (
        <div className="empty-state">
          <h2>Chưa có bản ghi phù hợp</h2>
          <p>Hãy thử đổi bộ lọc hoặc từ khóa.</p>
        </div>
      )}

      {!errorMessage && data !== null && data.items.length > 0 && (
        <>
          <div className={`table-wrap ${loading ? 'is-loading' : ''}`} aria-busy={loading}>
            <table className="table">
              <thead>
                <tr>
                  <th>Thời gian</th>
                  {platform && <th>Tổ chức</th>}
                  <th>Người thực hiện</th>
                  <th>Hành động</th>
                  <th>Nội dung</th>
                  <th>Địa chỉ IP</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((log) => (
                  <tr key={log.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(log.createdAt)}</td>
                    {platform && <td>{log.orgName ?? '—'}</td>}
                    <td>{log.actorEmail ?? '—'}</td>
                    <td>
                      <span
                        className={`status-badge ${
                          log.action === 'LOGIN_FAILED'
                            ? 'status-badge--rejected'
                            : 'status-badge--cancelled'
                        }`}
                      >
                        {actionLabels[log.action] ?? log.action}
                      </span>
                    </td>
                    <td>{log.summary ?? '—'}</td>
                    <td className="mono">{log.ip ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pagination">
            <span>
              Trang {data.page}/{data.totalPages} · {data.total} bản ghi
            </span>
            <div className="pagination-actions">
              <button
                className="btn-outline"
                onClick={() => setPage((p) => p - 1)}
                disabled={loading || data.page <= 1}
              >
                Trước
              </button>
              <button
                className="btn-outline"
                onClick={() => setPage((p) => p + 1)}
                disabled={loading || data.page >= data.totalPages}
              >
                Sau
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

type Gate = 'checking' | 'setup' | 'enter' | 'change' | 'open' | 'error';

// scope="org": nhật ký của tổ chức đang chọn, cần mã PIN do chủ sở hữu đặt; scope="platform": toàn hệ thống (chủ ứng dụng)
export default function AuditLogPage({ scope = 'org' }: { scope?: 'org' | 'platform' }) {
  const { current } = useOrg();
  const orgId = current?.id ?? '';
  const platform = scope === 'platform';
  const [gate, setGate] = useState<Gate>(platform ? 'open' : 'checking');
  const [canReset, setCanReset] = useState(false);

  useEffect(() => {
    if (platform) return;
    let cancelled = false;
    setGate('checking');
    getAuditPinStatus()
      .then((st) => {
        if (cancelled) return;
        setCanReset(st.canResetWithPassword);
        setGate(!st.hasPin ? 'setup' : hasAuditToken(orgId) ? 'open' : 'enter');
      })
      .catch(() => {
        if (!cancelled) setGate('error');
      });
    return () => {
      cancelled = true;
    };
  }, [platform, orgId]);

  if (gate === 'open') {
    return <AuditLogList platform={platform} onLocked={() => setGate('enter')} onChangePin={() => setGate('change')} />;
  }
  return (
    <div>
      <div className="page-header">
        <h1>Nhật ký thao tác</h1>
      </div>
      {gate === 'checking' && <p>Đang tải...</p>}
      {gate === 'error' && <div className="alert-error">Không tải được thông tin. Vui lòng thử lại.</div>}
      {(gate === 'setup' || gate === 'enter' || gate === 'change') && (
        <AuditPinGate
          orgId={orgId}
          mode={gate}
          canReset={canReset}
          onDone={() => setGate('open')}
          onCancel={gate === 'change' ? () => setGate('open') : undefined}
        />
      )}
    </div>
  );
}
