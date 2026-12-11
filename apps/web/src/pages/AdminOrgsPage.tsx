import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Lock, LogOut, Unlock } from 'lucide-react';
import { listAdminOrgs, suspendOrg, unsuspendOrg } from '../api/admin';
import type { AdminOrg } from '../api/admin';
import { isAbortError } from '../api/http';
import { useAuth } from '../auth/useAuth';
import './AdminPage.css';

export default function AdminOrgsPage() {
  const { user, signOut } = useAuth();
  const [orgs, setOrgs] = useState<AdminOrg[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [target, setTarget] = useState<AdminOrg | null>(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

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
    <div>
      <header className="admin-top">
        <img src="/logo.png" alt="TryTask" />
        <span className="admin-top-title">TryTask - Quản trị ứng dụng</span>
        <div className="admin-top-spacer" />
        <span className="admin-top-user">{user?.email}</span>
        <button className="icon-btn" onClick={signOut} aria-label="Đăng xuất" title="Đăng xuất">
          <LogOut size={18} />
        </button>
      </header>

      <main className="admin-main">
        <h1>Doanh nghiệp đang sử dụng</h1>
        <p className="admin-sub">
          Bạn chỉ thấy thông tin tổ chức, không xem được dữ liệu nhân sự bên trong.
        </p>

        {error && <div className="admin-error">{error}</div>}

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
                  <th>Trạng thái</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {orgs.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <strong>{o.name}</strong>
                    </td>
                    <td>{o.ownerEmail ?? '—'}</td>
                    <td>{o.memberCount}</td>
                    <td>{new Date(o.createdAt).toLocaleDateString('vi-VN')}</td>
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
                {orgs.length === 0 && (
                  <tr>
                    <td colSpan={6}>Chưa có tổ chức nào.</td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </main>

      {target && (
        <div className="admin-overlay" onClick={() => !saving && closeModal()}>
          <form className="admin-modal" onClick={(e) => e.stopPropagation()} onSubmit={handleSuspend}>
            <h2>Khóa tổ chức "{target.name}"</h2>
            <div>Thành viên sẽ không dùng được tổ chức này cho đến khi bạn mở khóa. Dữ liệu vẫn được giữ nguyên.</div>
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