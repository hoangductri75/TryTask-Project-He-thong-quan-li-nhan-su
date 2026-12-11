import { useEffect, useState } from 'react';
import { Megaphone, Trash2 } from 'lucide-react';
import { deleteAnnouncement, listAnnouncements } from '../api/announcements';
import type { AnnouncementItem } from '../api/announcements';
import { isAbortError } from '../api/http';
import { useAuth } from '../auth/useAuth';
import AnnouncementModal from '../components/AnnouncementModal';
import { useOrg } from '../org/useOrg';
import { teamErrorText } from '../utils/teamErrors';
import './AnnouncementsPage.css';

type Loaded = { key: string; items: AnnouncementItem[]; error: string | null };

function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false });
}

export default function AnnouncementsPage() {
  const { user } = useAuth();
  const { current, loading: orgLoading } = useOrg();

  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<Loaded | null>(null);
  const [composing, setComposing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const orgId = current?.id ?? null;
  const permissions = current?.permissions ?? [];
  const canSend = permissions.includes('announcement.send');
  const canModerate = permissions.includes('org.manage');

  const key = `${orgId}|${reload}`;
  const loading = orgId !== null && result?.key !== key;

  useEffect(() => {
    if (!orgId) return;
    const controller = new AbortController();

    listAnnouncements(orgId, controller.signal)
      .then((items) => setResult({ key, items, error: null }))
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setResult({ key, items: [], error: teamErrorText(err) });
      });

    return () => controller.abort();
  }, [key, orgId]);

  // Thông báo thành công tự tắt sau 5 giây
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  const items = result?.items ?? [];
  const errorMessage = !loading ? (result?.error ?? null) : null;

  const handleDelete = async (item: AnnouncementItem) => {
    if (!orgId) return;
    if (!window.confirm(`Xóa thông báo "${item.title}"?`)) return;
    setActionError(null);
    try {
      await deleteAnnouncement(orgId, item.id);
      setNotice('Đã xóa thông báo.');
    } catch (err) {
      setActionError(teamErrorText(err));
    } finally {
      setReload((c) => c + 1);
    }
  };

  if (orgLoading) {
    return <div className="empty-state">Đang tải...</div>;
  }

  if (!current) {
    return (
      <div className="empty-state">
        <h2>Bạn chưa thuộc tổ chức nào</h2>
        <p>Bấm nút + ở thanh trên cùng để tạo tổ chức mới.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="page-header-row">
        <div className="page-header">
          <h1>Thông báo chung</h1>
          <p>Thông báo từ ban lãnh đạo gửi tới toàn bộ {current.name}</p>
        </div>
        {canSend && (
          <button className="btn-primary btn-primary--inline" onClick={() => setComposing(true)}>
            <Megaphone size={16} aria-hidden="true" />
            Gửi thông báo
          </button>
        )}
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
          <h2>Không tải được thông báo</h2>
          <p>{errorMessage}</p>
          <button className="btn-outline state-action" onClick={() => setReload((c) => c + 1)}>
            Thử lại
          </button>
        </div>
      )}

      {!errorMessage && result && items.length === 0 && !loading && (
        <div className="empty-state">
          <h2>Chưa có thông báo nào</h2>
          <p>{canSend ? 'Bấm "Gửi thông báo" để thông báo cho toàn bộ tổ chức.' : 'Thông báo mới sẽ hiện ở đây.'}</p>
        </div>
      )}

      {!errorMessage && items.length > 0 && (
        <div className="announce-list" aria-busy={loading} style={{ opacity: loading ? 0.55 : 1 }}>
          {items.map((item) => {
            const canDelete = canModerate || (canSend && item.authorId === user?.id);
            return (
              <article className="announce-card" key={item.id}>
                <div className="announce-head">
                  <div>
                    <h2 className="announce-title">{item.title}</h2>
                    <div className="announce-meta">
                      {item.authorName} · {formatWhen(item.createdAt)}
                    </div>
                  </div>
                  {canDelete && (
                    <button
                      className="icon-btn"
                      title="Xóa thông báo"
                      aria-label={`Xóa thông báo ${item.title}`}
                      onClick={() => void handleDelete(item)}
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
                <p className="announce-body">{item.body}</p>
              </article>
            );
          })}
        </div>
      )}

      {composing && (
        <AnnouncementModal
          orgId={current.id}
          orgName={current.name}
          onClose={() => setComposing(false)}
          onSent={(message) => {
            setComposing(false);
            setNotice(message);
            setReload((c) => c + 1);
          }}
        />
      )}
    </div>
  );
}