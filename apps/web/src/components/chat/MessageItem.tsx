import { useEffect, useRef, useState } from 'react';
import type { TouchEvent as ReactTouchEvent } from 'react';
import { Copy, FileText, MoreHorizontal, Pencil, Pin, Reply, Trash2 } from 'lucide-react';
import { apiDownload } from '../../api/http';
import { EMOJIS } from '../../api/chat';
import type { ChatMessage } from '../../api/chat';
import PersonLink from '../PersonLink';
import ConfirmDialog from '../ConfirmDialog';
import Avatar from '../Avatar';

export function timeText(iso: string) {
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' })
    : d.toLocaleString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Ho_Chi_Minh',
      });
}

export function previewText(m: ChatMessage | null) {
  if (!m) return 'Chưa có tin nhắn';
  if (m.deleted) return 'Tin nhắn đã được thu hồi';
  if (m.file) {
    if (m.file.type.startsWith('image/')) return 'Đã gửi một ảnh';
    if (m.file.type.startsWith('video/')) return 'Đã gửi một video';
    if (m.file.type.startsWith('audio/')) return 'Đã gửi tin nhắn thoại';
    return `Đã gửi tệp ${m.file.name}`;
  }
  return m.body;
}

// Tệp trong tin nhắn: ảnh, video hiển thị luôn; tài liệu bấm để tải về
export function FileView({ message, small = false }: { message: ChatMessage; small?: boolean }) {
  const file = message.file!;
  const media = file.type.startsWith('image/') || file.type.startsWith('video/') || file.type.startsWith('audio/');
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!media) return;
    let revoked = false;
    let created: string | null = null;
    apiDownload(`/chat/files/${message.id}`)
      .then((blob) => {
        if (revoked) return;
        created = URL.createObjectURL(blob);
        setUrl(created);
      })
      .catch(() => setFailed(true));
    return () => {
      revoked = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [media, message.id]);

  const download = async () => {
    try {
      const blob = await apiDownload(`/chat/files/${message.id}`);
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(href);
    } catch {
      setFailed(true);
    }
  };

  if (failed) return <span className="chat-file-error">Không tải được tệp</span>;
  if (media && !url) return <span className="chat-file-loading">Đang tải...</span>;
  const cls = small ? 'chat-img chat-img--small' : 'chat-img';
  if (file.type.startsWith('image/') && url)
    return (
      <a href={url} target="_blank" rel="noreferrer">
        <img className={cls} src={url} alt={file.name} />
      </a>
    );
  if (file.type.startsWith('audio/') && url) return <audio className="chat-voice" src={url} controls preload="metadata" />;
  if (file.type.startsWith('video/') && url) return <video className={cls} src={url} controls preload="metadata" />;
  return (
    <button type="button" className="chat-doc" onClick={download}>
      <FileText size={18} />
      <span>{file.name}</span>
    </button>
  );
}

type Props = {
  m: ChatMessage;
  mine: boolean;
  isGroup: boolean;
  senderAvatarUrl?: string | null;
  canModerate: boolean;
  onReply: (m: ChatMessage) => void;
  onReact: (id: string, emoji: string) => void;
  onPin: (id: string) => void;
  onEdit: (id: string, body: string) => Promise<boolean>;
  onRecall: (id: string) => void;
};

export default function MessageItem({ m, mine, isGroup, senderAvatarUrl, canModerate, onReply, onReact, onPin, onEdit, onRecall }: Props) {
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmRecall, setConfirmRecall] = useState(false);
  const [draft, setDraft] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const pressTimer = useRef<number | null>(null);
  const pressStart = useRef<{ x: number; y: number } | null>(null);

  // Menu đóng khi bấm hoặc chạm ra ngoài
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('touchstart', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('touchstart', close);
    };
  }, [menu]);

  // Điện thoại: nhấn giữ tin nhắn khoảng nửa giây thì mở menu (thả tay hoặc lướt đi thì hủy)
  const cancelPress = () => {
    if (pressTimer.current !== null) window.clearTimeout(pressTimer.current);
    pressTimer.current = null;
  };
  const onTouchStart = (e: ReactTouchEvent) => {
    if ((e.target as Element).closest('a, button, audio, video, input, textarea')) return;
    const t = e.touches[0];
    pressStart.current = { x: t.clientX, y: t.clientY };
    cancelPress();
    pressTimer.current = window.setTimeout(() => {
      pressTimer.current = null;
      navigator.vibrate?.(15);
      setMenu(true);
    }, 450);
  };
  const onTouchMove = (e: ReactTouchEvent) => {
    const s = pressStart.current;
    if (!s || pressTimer.current === null) return;
    const t = e.touches[0];
    if (Math.hypot(t.clientX - s.x, t.clientY - s.y) > 10) cancelPress();
  };
  useEffect(() => cancelPress, []);

  const startEdit = () => {
    setDraft(m.body);
    setEditing(true);
    setMenu(false);
  };

  const saveEdit = async () => {
    const body = draft.trim();
    if (body === '' || body === m.body) return setEditing(false);
    if (await onEdit(m.id, body)) setEditing(false);
  };

  // Ảnh đại diện người gửi: hiện ở tin của người khác (cả nhóm lẫn chat cá nhân)
  const showAvatar = !mine;
  const avatar = showAvatar && (
    <span className="chat-msg-avatar">
      <PersonLink id={m.senderId}>
        <Avatar name={m.senderName ?? ''} url={senderAvatarUrl} size={28} />
      </PersonLink>
    </span>
  );
  const msgClass = `chat-msg ${mine ? 'chat-msg--mine' : ''} ${showAvatar ? 'chat-msg--avatar' : ''}`;

  if (m.deleted) {
    return (
      <div className={msgClass}>
        {avatar}
        <div className="chat-bubble chat-bubble--deleted">Tin nhắn đã được thu hồi</div>
        <small className="chat-time">{timeText(m.createdAt)}</small>
      </div>
    );
  }

  return (
    <div className={msgClass} id={`msg-${m.id}`} ref={rootRef}>
      {avatar}
      {!mine && isGroup && <small className="chat-sender">
          <PersonLink id={m.senderId}>{m.senderName ?? ''}</PersonLink>
        </small>}
      <div
        className="chat-bubble-row"
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={cancelPress}
        onTouchCancel={cancelPress}
        onContextMenu={(e) => {
          // Trên điện thoại, nhấn giữ sinh ra menu của trình duyệt: thay bằng menu của tin nhắn
          if (window.matchMedia('(hover: none)').matches) {
            e.preventDefault();
            setMenu(true);
          }
        }}
      >
        <div className="chat-bubble">
          {m.pinned && (
            <span className="chat-pinned" title="Đã ghim">
              <Pin size={12} /> Đã ghim
            </span>
          )}
          {m.replyTo && (
            <button
              type="button"
              className="chat-quote"
              onClick={() => document.getElementById(`msg-${m.replyTo!.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })}
            >
              <strong>{m.replyTo.senderName}</strong>
              <span>
                {m.replyTo.deleted ? 'Tin nhắn đã được thu hồi' : m.replyTo.body || (m.replyTo.fileName ? `Tệp: ${m.replyTo.fileName}` : '')}
              </span>
            </button>
          )}
          {m.file && <FileView message={m} />}
          {editing ? (
            <div className="chat-edit">
              <input
                className="input"
                value={draft}
                maxLength={4000}
                autoFocus
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void saveEdit();
                  if (e.key === 'Escape') setEditing(false);
                }}
              />
              <span className="chat-edit-actions">
                <button type="button" onClick={() => void saveEdit()}>
                  Lưu
                </button>
                <button type="button" onClick={() => setEditing(false)}>
                  Hủy
                </button>
              </span>
            </div>
          ) : (
            m.body && <div className="chat-text">{m.body}</div>
          )}
        </div>

        <button
          type="button"
          className="chat-more"
          aria-label="Tùy chọn tin nhắn"
          aria-expanded={menu}
          onClick={() => setMenu((v) => !v)}
        >
          <MoreHorizontal size={16} />
        </button>

        {menu && (
          <div className={`chat-menu ${mine ? 'chat-menu--mine' : ''}`} role="menu">
            <div className="chat-emojis">
              {EMOJIS.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => {
                    onReact(m.id, e);
                    setMenu(false);
                  }}
                >
                  {e}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                onReply(m);
                setMenu(false);
              }}
            >
              <Reply size={14} /> Trả lời
            </button>
            <button
              type="button"
              onClick={() => {
                onPin(m.id);
                setMenu(false);
              }}
            >
              <Pin size={14} /> {m.pinned ? 'Bỏ ghim' : 'Ghim'}
            </button>
            {m.body && (
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(m.body);
                  setMenu(false);
                }}
              >
                <Copy size={14} /> Sao chép
              </button>
            )}
            {mine && !m.file && (
              <button type="button" onClick={startEdit}>
                <Pencil size={14} /> Sửa
              </button>
            )}
            {(mine || canModerate) && (
              <button
                type="button"
                className="chat-menu-danger"
                onClick={() => {
                  setMenu(false);
                  setConfirmRecall(true);
                }}
              >
                <Trash2 size={14} /> Thu hồi
              </button>
            )}
          </div>
        )}
      </div>

      {m.reactions.length > 0 && (
        <div className="chat-reactions">
          {m.reactions.map((r) => (
            <button
              key={r.emoji}
              type="button"
              className={`chat-reaction ${r.mine ? 'chat-reaction--mine' : ''}`}
              onClick={() => onReact(m.id, r.emoji)}
            >
              {r.emoji} {r.count}
            </button>
          ))}
        </div>
      )}
      <small className="chat-time">
        {timeText(m.createdAt)}
        {m.edited ? ' · đã chỉnh sửa' : ''}
      </small>

      {confirmRecall && (
        <ConfirmDialog
          title="Thu hồi tin nhắn?"
          danger
          confirmText="Thu hồi"
          onCancel={() => setConfirmRecall(false)}
          onConfirm={() => {
            setConfirmRecall(false);
            onRecall(m.id);
          }}
        >
          <p>Mọi người trong cuộc trò chuyện sẽ không còn thấy nội dung tin nhắn này.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
