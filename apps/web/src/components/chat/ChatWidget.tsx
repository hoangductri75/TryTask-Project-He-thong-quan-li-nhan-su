import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowLeft, FileText, MessageSquare, Paperclip, Phone, Plus, Send, Users, Video, X } from 'lucide-react';
import { apiDownload } from '../../api/http';
import {
  connectStream,
  createGroup,
  listConversations,
  listMessages,
  listPeople,
  markRead,
  openDirect,
  sendFile,
  sendText,
} from '../../api/chat';
import type { ChatMessage, ChatPerson, Conversation } from '../../api/chat';
import { useAuth } from '../../auth/useAuth';
import { useOrg } from '../../org/useOrg';
import Avatar from '../Avatar';
import CallOverlay from './CallOverlay';
import { useCall } from './useCall';
import './ChatWidget.css';

type View = 'list' | 'chat' | 'new' | 'group';

const ACCEPT = 'image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx';

function timeText(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  return sameDay
    ? d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' })
    : d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });
}

function previewText(m: ChatMessage | null) {
  if (!m) return 'Chưa có tin nhắn';
  if (m.file) {
    if (m.file.type.startsWith('image/')) return 'Đã gửi một ảnh';
    if (m.file.type.startsWith('video/')) return 'Đã gửi một video';
    return `Đã gửi tệp ${m.file.name}`;
  }
  return m.body;
}

const sendErrors: Record<string, string> = {
  'Tep qua lon (toi da 25MB)': 'Tệp quá lớn (tối đa 25MB).',
  'Chi gui duoc anh, video, PDF hoac tai lieu Word, Excel, PowerPoint': 'Chỉ gửi được ảnh, video, PDF hoặc tài liệu Word, Excel, PowerPoint.',
  'Chi quan ly moi duoc tao nhom': 'Chỉ cấp quản lý mới tạo được nhóm.',
};

// Tệp trong tin nhắn: ảnh, video hiển thị luôn; tài liệu bấm để tải về
function FileView({ message }: { message: ChatMessage }) {
  const file = message.file!;
  const media = file.type.startsWith('image/') || file.type.startsWith('video/');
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
  if (file.type.startsWith('image/') && url)
    return (
      <a href={url} target="_blank" rel="noreferrer">
        <img className="chat-img" src={url} alt={file.name} />
      </a>
    );
  if (file.type.startsWith('video/') && url) return <video className="chat-img" src={url} controls preload="metadata" />;
  return (
    <button type="button" className="chat-doc" onClick={download}>
      <FileText size={18} />
      <span>{file.name}</span>
    </button>
  );
}

export default function ChatWidget() {
  const { user } = useAuth();
  const { current } = useOrg();
  const orgId = current?.id ?? null;

  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>('list');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [canGroup, setCanGroup] = useState(false);
  const [active, setActive] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [people, setPeople] = useState<ChatPerson[]>([]);
  const [search, setSearch] = useState('');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [groupName, setGroupName] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const fileInput = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<string | null>(null);
  const openRef = useRef(false);
  const orgRef = useRef<string | null>(null);
  activeRef.current = view === 'chat' ? (active?.id ?? null) : null;
  openRef.current = open;
  orgRef.current = orgId;

  const call = useCall(user?.id);
  const handleCallEvent = call.handleEvent;

  const reloadList = useCallback(async () => {
    try {
      const data = await listConversations();
      setConversations(data.conversations);
      setCanGroup(data.canCreateGroup);
    } catch {
      // Mạng chập chờn: lần tải sau sẽ cập nhật
    }
  }, []);

  // Đổi tổ chức: tải lại danh sách và về màn hình đầu
  useEffect(() => {
    setConversations([]);
    setActive(null);
    setMessages([]);
    setView('list');
    if (orgId) void reloadList();
  }, [orgId, reloadList]);

  // Kết nối luồng thời gian thực
  useEffect(() => {
    if (!user) return;
    return connectStream({
      onMessage: ({ orgId: evOrg, message }) => {
        if (evOrg !== orgRef.current) return;
        if (activeRef.current === message.conversationId && openRef.current) {
          setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]));
          void markRead(message.conversationId).catch(() => undefined);
        }
        void reloadList();
      },
      onConversation: ({ orgId: evOrg }) => {
        if (evOrg === orgRef.current) void reloadList();
      },
      onCall: (e) => {
        if (e.orgId === orgRef.current) void handleCallEvent(e);
      },
    });
  }, [user, reloadList, handleCallEvent]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [messages, view, open]);

  const openConversation = useCallback(
    async (conv: Conversation) => {
      setActive(conv);
      setView('chat');
      setError(null);
      setMessages([]);
      try {
        const data = await listMessages(conv.id);
        setMessages(data.messages);
        await markRead(conv.id);
        void reloadList();
      } catch {
        setError('Không tải được tin nhắn.');
      }
    },
    [reloadList],
  );

  const showPeople = async (next: View) => {
    setView(next);
    setSearch('');
    setPicked(new Set());
    setGroupName('');
    try {
      const data = await listPeople();
      setPeople(data.people);
      setCanGroup(data.canCreateGroup);
    } catch {
      setError('Không tải được danh bạ.');
    }
  };

  const startDirect = async (person: ChatPerson) => {
    try {
      const conv = await openDirect(person.userId);
      await openConversation(conv);
    } catch {
      setError('Không mở được cuộc trò chuyện.');
    }
  };

  const submitGroup = async () => {
    if (groupName.trim() === '' || picked.size === 0) {
      setError('Nhập tên nhóm và chọn ít nhất một thành viên.');
      return;
    }
    try {
      const conv = await createGroup(groupName.trim(), [...picked]);
      await reloadList();
      await openConversation(conv);
    } catch (err) {
      const m = (err as { serverMessage?: string | null }).serverMessage ?? '';
      setError(sendErrors[m] ?? 'Không tạo được nhóm.');
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!active || body === '' || sending) return;
    setSending(true);
    setError(null);
    try {
      const m = await sendText(active.id, body);
      setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
      setText('');
      void reloadList();
    } catch {
      setError('Không gửi được tin nhắn.');
    } finally {
      setSending(false);
    }
  };

  const attach = async (file: File | undefined) => {
    if (!file || !active) return;
    setSending(true);
    setError(null);
    try {
      const m = await sendFile(active.id, file);
      setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
      void reloadList();
    } catch (err) {
      const m = (err as { serverMessage?: string | null }).serverMessage ?? '';
      setError(sendErrors[m] ?? 'Không gửi được tệp.');
    } finally {
      setSending(false);
    }
  };

  if (!user || !orgId) return null;

  const unreadTotal = conversations.reduce((s, c) => s + c.unread, 0);
  const filtered = people.filter((p) => p.name.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <>
      <button
        type="button"
        className="chat-fab"
        aria-label={open ? 'Đóng chat' : 'Mở chat'}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? <X size={24} /> : <MessageSquare size={24} />}
        {!open && unreadTotal > 0 && <span className="chat-badge">{unreadTotal > 99 ? '99+' : unreadTotal}</span>}
      </button>

      {open && (
        <section className="chat-panel" aria-label="Chat nội bộ">
          {view === 'list' && (
            <>
              <div className="chat-head">
                <strong>Tin nhắn</strong>
                <span className="chat-head-actions">
                  {canGroup && (
                    <button type="button" aria-label="Tạo nhóm" title="Tạo nhóm" onClick={() => void showPeople('group')}>
                      <Users size={18} />
                    </button>
                  )}
                  <button type="button" aria-label="Tin nhắn mới" title="Tin nhắn mới" onClick={() => void showPeople('new')}>
                    <Plus size={18} />
                  </button>
                </span>
              </div>
              <div className="chat-list">
                {conversations.length === 0 && (
                  <div className="chat-empty">Chưa có cuộc trò chuyện. Bấm dấu + để nhắn cho đồng nghiệp.</div>
                )}
                {conversations.map((c) => (
                  <button key={c.id} type="button" className="chat-item" onClick={() => void openConversation(c)}>
                    <Avatar name={c.name} url={c.avatarUrl} size={40} />
                    <span className="chat-item-main">
                      <span className="chat-item-top">
                        <strong>{c.name}</strong>
                        <small>{timeText(c.lastMessageAt)}</small>
                      </span>
                      <span className="chat-item-sub">{previewText(c.lastMessage)}</span>
                    </span>
                    {c.unread > 0 && <span className="chat-badge chat-badge--inline">{c.unread}</span>}
                  </button>
                ))}
              </div>
            </>
          )}

          {(view === 'new' || view === 'group') && (
            <>
              <div className="chat-head">
                <button type="button" aria-label="Quay lại" onClick={() => setView('list')}>
                  <ArrowLeft size={18} />
                </button>
                <strong>{view === 'group' ? 'Tạo nhóm' : 'Tin nhắn mới'}</strong>
                <span />
              </div>
              {view === 'group' && (
                <input
                  className="input chat-search"
                  placeholder="Tên nhóm"
                  maxLength={80}
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                />
              )}
              <input
                className="input chat-search"
                placeholder="Tìm đồng nghiệp..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {error && <div className="chat-error">{error}</div>}
              <div className="chat-list">
                {filtered.map((p) => (
                  <button
                    key={p.userId}
                    type="button"
                    className="chat-item"
                    onClick={() => {
                      if (view === 'new') void startDirect(p);
                      else
                        setPicked((prev) => {
                          const next = new Set(prev);
                          if (next.has(p.userId)) next.delete(p.userId);
                          else next.add(p.userId);
                          return next;
                        });
                    }}
                  >
                    <Avatar name={p.name} url={p.avatarUrl} size={36} />
                    <span className="chat-item-main">
                      <strong>{p.name}</strong>
                      <span className="chat-item-sub">{p.roleName}</span>
                    </span>
                    {view === 'group' && <input type="checkbox" readOnly checked={picked.has(p.userId)} />}
                    {view === 'new' && p.online && <span className="chat-online" title="Đang trực tuyến" />}
                  </button>
                ))}
                {filtered.length === 0 && <div className="chat-empty">Không có ai khác trong tổ chức.</div>}
              </div>
              {view === 'group' && (
                <button type="button" className="btn-primary chat-create" onClick={() => void submitGroup()}>
                  Tạo nhóm ({picked.size})
                </button>
              )}
            </>
          )}

          {view === 'chat' && active && (
            <>
              <div className="chat-head">
                <button
                  type="button"
                  aria-label="Quay lại"
                  onClick={() => {
                    setView('list');
                    void reloadList();
                  }}
                >
                  <ArrowLeft size={18} />
                </button>
                <span className="chat-head-title">
                  <strong>{active.name}</strong>
                  <small>
                    {active.type === 'GROUP' ? `${active.memberCount} thành viên` : active.online ? 'Đang trực tuyến' : 'Ngoại tuyến'}
                  </small>
                </span>
                {active.type === 'DIRECT' && active.peerUserId ? (
                  <span className="chat-head-actions">
                    <button
                      type="button"
                      aria-label="Gọi thoại"
                      title="Gọi thoại"
                      onClick={() => void call.start(active.id, active.peerUserId!, active.name, false)}
                    >
                      <Phone size={18} />
                    </button>
                    <button
                      type="button"
                      aria-label="Gọi video"
                      title="Gọi video"
                      onClick={() => void call.start(active.id, active.peerUserId!, active.name, true)}
                    >
                      <Video size={18} />
                    </button>
                  </span>
                ) : (
                  <span />
                )}
              </div>

              <div className="chat-messages" role="log">
                {messages.map((m) => {
                  const mine = m.senderId === user.id;
                  return (
                    <div key={m.id} className={`chat-msg ${mine ? 'chat-msg--mine' : ''}`}>
                      {!mine && active.type === 'GROUP' && <small className="chat-sender">{m.senderName ?? ''}</small>}
                      <div className="chat-bubble">
                        {m.file && <FileView message={m} />}
                        {m.body && <div>{m.body}</div>}
                      </div>
                      <small className="chat-time">{timeText(m.createdAt)}</small>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>

              {(error || call.error) && <div className="chat-error">{error ?? call.error}</div>}

              <form className="chat-form" onSubmit={submit}>
                <input
                  ref={fileInput}
                  type="file"
                  accept={ACCEPT}
                  hidden
                  onChange={(e) => {
                    void attach(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button type="button" className="chat-attach" aria-label="Đính kèm tệp" onClick={() => fileInput.current?.click()} disabled={sending}>
                  <Paperclip size={18} />
                </button>
                <input
                  className="input"
                  placeholder="Nhập tin nhắn..."
                  maxLength={4000}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  disabled={sending}
                />
                <button type="submit" className="chat-send" aria-label="Gửi" disabled={sending || text.trim() === ''}>
                  <Send size={18} />
                </button>
              </form>
            </>
          )}
        </section>
      )}

      {call.call && (
        <CallOverlay
          call={call.call}
          localStream={call.localStream}
          remoteStream={call.remoteStream}
          muted={call.muted}
          cameraOff={call.cameraOff}
          onAccept={() => void call.accept()}
          onReject={call.reject}
          onHangup={call.hangup}
          onToggleMute={call.toggleMute}
          onToggleCamera={call.toggleCamera}
        />
      )}
    </>
  );
}
