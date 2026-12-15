import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Bell } from 'lucide-react';
import { listNotifications, markAllRead, markRead } from '../../api/notifications';
import type { AppNotification, NotificationsResponse } from '../../api/notifications';
import './NotificationBell.css';

const POLL_MS = 60_000; // hỏi Backend mỗi 60 giây

function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour12: false,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function NotificationBell() {
  const navigate = useNavigate();
  const rootRef = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<NotificationsResponse | null>(null);
  const [open, setOpen] = useState(false);
  const [reload, setReload] = useState(0);

  // Tải thông báo khi mở trang, mỗi khi bấm đánh dấu đã đọc, và định kỳ 60 giây (chỉ khi tab đang hiện)
  useEffect(() => {
    let controller: AbortController | null = null;

    const load = () => {
      controller?.abort();
      controller = new AbortController();
      listNotifications(controller.signal)
        .then(setData)
        .catch(() => {
          // Bỏ qua lỗi, lần hỏi sau sẽ thử lại
        });
    };

    load();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, POLL_MS);

    return () => {
      clearInterval(timer);
      controller?.abort();
    };
  }, [reload]);

  // Khi đang mở: bấm ra ngoài hoặc phím Esc thì đóng
  useEffect(() => {
    if (!open) return;

    const onMouseDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const openItem = async (n: AppNotification) => {
    setOpen(false);
    if (!n.read) {
      try {
        await markRead(n.id);
      } catch {
        // Không đánh dấu được cũng không sao, vẫn mở trang liên quan
      }
      setReload((c) => c + 1);
    }
    if (n.taskId) navigate(`/tasks?open=${n.taskId}`);
    else if (n.type === 'PAYROLL') navigate('/payslips');
    else if (n.type === 'ANNOUNCEMENT') navigate('/announcements');
    else if (n.type === 'JOIN_REQUEST') navigate('/organization');
    else if (n.type === 'WFH_REQUEST') navigate('/approvals');
    else if (n.type === 'WFH_DECISION') navigate('/attendance');
  };

  const readAll = async () => {
    try {
      await markAllRead();
    } catch {
      // Bỏ qua
    }
    setReload((c) => c + 1);
  };

  const unread = data?.unreadCount ?? 0;
  const items = data?.items ?? [];

  return (
    <div className="bell" ref={rootRef}>
      <button
        className="icon-btn"
        aria-label={unread > 0 ? `Thông báo (${unread} chưa đọc)` : 'Thông báo'}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Bell size={18} />
      </button>
      {unread > 0 && <span className="bell-badge">{unread > 99 ? '99+' : unread}</span>}

      {open && (
        <div className="bell-panel" role="region" aria-label="Danh sách thông báo">
          <div className="bell-head">
            <span>Thông báo</span>
            <button className="bell-link" onClick={readAll} disabled={unread === 0}>
              Đánh dấu tất cả đã đọc
            </button>
          </div>

          {items.length === 0 ? (
            <div className="bell-empty">Chưa có thông báo nào</div>
          ) : (
            items.map((n) => (
              <button
                key={n.id}
                className={`bell-item ${n.read ? '' : 'bell-item--unread'}`}
                onClick={() => openItem(n)}
              >
                {n.title}
                <span className="bell-time">{formatWhen(n.createdAt)}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}