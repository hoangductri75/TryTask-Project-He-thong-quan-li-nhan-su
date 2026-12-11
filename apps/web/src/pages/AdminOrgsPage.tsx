import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { Lock, MessageCircle, Unlock } from 'lucide-react';
import { listAdminOrgs, suspendOrg, unsuspendOrg } from '../api/admin';
import type { AdminOrg } from '../api/admin';
import { isAbortError } from '../api/http';
import { dateVN, planLabel } from '../utils/plan';
import OrgStats from '../components/OrgStats';
import './AdminPage.css';

const PAGE_SIZE = 15;

export default function AdminOrgsPage() {
  const navigate = useNavigate();
  const [orgs, setOrgs] = useState<AdminOrg[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [target, setTarget] = useState<AdminOrg | null>(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const controller = new AbortController();
    listAdminOrgs(controller.signal)
      .then((list) => {
        setOrgs(list);
        setError(null);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setError('Không tải được danh sách tổ chức.');
        setLoading(false);
      });
    return () => controller.abort();
  }, [reload]);

  // Tự làm mới trạng thái mỗi 30 giây
  useEffect(() => {
    const timer = setInterval(() => setReload((c) => c + 1), 30000);
    return () => clearInterval(timer);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return orgs;
    return orgs.filter(
      (o) => o.name.toLowerCase().includes(q) || (o.ownerEmail ?? '').toLowerCase().includes(q),
    );
  }, [orgs, query]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  const shown = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const closeModal = () => {
    setTarget(null);
    setReason('');
  };

  const handleSuspend = async (e: FormEvent) => {
    e.preventDefault();
    if (!target) return;
    if (reason.trim().length < 3) {
      setError('Hãy nhập lý do khóa (ít nhất 3 ký tự).');
      return;
    }
    setSaving(true);
    try {
      await suspendOrg(target.id, reason.trim());
      closeModal();
      setError(null);
      setReload((c) => c + 1);
    } catch {
      setError('Không khóa được tổ chức. Vui lòng thử lại.');
    } finally {
      setSaving(false);
    }
  };

  const handleUnsuspend = async (org: AdminOrg) => {
    if (!window.confirm(`Mở khóa tổ chức "${org.name}"?`)) return;
    try {
      await unsuspendOrg(org.id);
      setError(null);
      setReload((c) => c + 1);
    } catch {
      setError('Không mở khóa được tổ chức. Vui lòng thử lại.');
    }
  };

  return (
    <div className="admin-main">
      <h1>Doanh nghiệp đang sử dụng ({orgs.length})</h1>
      <p className="admin-sub">
        Bạn chỉ thấy thông tin tổ chức, không xem được dữ liệu nhân sự bên trong.
      </p>

      {error && <div className="admin-error">{error}</div>}

      <OrgStats orgs={orgs} />

      <input
        className="admin-search"
        placeholder="Tìm theo tên tổ chức hoặc email chủ sở hữu..."
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setPage(1);
        }}
      />

      <div className="admin-card">
        {loading ? (
          <div style={{ padding: 24 }}>Đang tải...</div>
        ) : (
          <table className="admin-table">
            <thead>
              <tr>
                <th>Tổ chức</th>
                <th>Chủ sở hữu</th>
                <th>Thành viên</th>
                <th>Ngày tạo</th>
                <th>Gói sử dụng</th>
                <th>Trạng thái</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {shown.map((o) => (
                <tr key={o.id}>
                  <td>
                    <strong>{o.name}</strong>
                  </td>
                  <td>{o.ownerEmail ?? '—'}</td>
                  <td>{o.memberCount}</td>
                  <td>{new Date(o.createdAt).toLocaleDateString('vi-VN')}</td>
                  <td>
                    {planLabel(o.plan)}
                    {o.accessUntil && <div className="admin-reason">đến {dateVN(o.accessUntil)}</div>}
                  </td>
                  <td>
                    {o.status === 'SUSPENDED' ? (
                      <>
                        <span className="admin-badge admin-badge--off">Đã khóa</span>
                        {o.suspendedReason && (
                          <div className="admin-reason">Lý do: {o.suspendedReason}</div>
                        )}
                      </>
                    ) : (
                      <span className="admin-badge admin-badge--ok">Đang hoạt động</span>
                    )}
                  </td>
                  <td className="admin-actions">
                    <button className="btn-outline" onClick={() => navigate(`/admin/support?org=${o.id}`)}>
                      <MessageCircle size={14} />
                      {o.unreadSupport > 0 ? ` Chat (${o.unreadSupport})` : ' Chat'}
                    </button>{' '}
                    {o.status === 'SUSPENDED' ? (
                      <button className="btn-outline" onClick={() => handleUnsuspend(o)}>
                        <Unlock size={14} /> Mở khóa
                      </button>
                    ) : (
                      <button className="btn-outline" onClick={() => setTarget(o)}>
                        <Lock size={14} /> Khóa
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={7}>Không có tổ chức nào.</td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      {pages > 1 && (
        <div className="admin-pager">
          <button className="btn-outline" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>
            Trước
          </button>
          <span>
            Trang {currentPage}/{pages}
          </span>
          <button className="btn-outline" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)}>
            Sau
          </button>
        </div>
      )}

      {target && (
        <div className="admin-overlay" onClick={() => !saving && closeModal()}>
          <form className="admin-modal" onClick={(e) => e.stopPropagation()} onSubmit={handleSuspend}>
            <h2>Khóa tổ chức "{target.name}"</h2>
            <div>
              Thành viên sẽ không dùng được tổ chức này cho đến khi bạn mở khóa. Dữ liệu vẫn được giữ nguyên.
            </div>
            <textarea
              placeholder="Lý do khóa (người dùng sẽ thấy lý do này)"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={500}
              disabled={saving}
            />
            <div className="admin-modal-actions">
              <button type="button" className="btn-outline" onClick={closeModal} disabled={saving}>
                Hủy
              </button>
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? 'Đang khóa...' : 'Khóa tổ chức'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}