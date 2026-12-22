import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { ArrowLeft, Bot, Info, Mic, Paperclip, Phone, Pin, Search, Send, Video, X } from 'lucide-react';
import { useVoiceRecorder } from './useVoiceRecorder';
import { searchMessages } from '../../api/chat';
import type { ChatMessage, SearchResult } from '../../api/chat';
import { useAuth } from '../../auth/useAuth';
import { useOrg } from '../../org/useOrg';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import PersonModal from '../PersonModal';
import MessageItem, { previewText, timeText } from './MessageItem';
import type { useChatController } from './useChatController';

type Controller = ReturnType<typeof useChatController>;

const ACCEPT = 'image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx';

type Props = {
  c: Controller;
  variant: 'panel' | 'page';
  onBack?: () => void; // nút quay lại danh sách (khung nhỏ và điện thoại)
  onToggleInfo?: () => void;
  onNavigate?: () => void; // đóng khung nhỏ khi bấm liên kết của Trợ lý
  onClose?: () => void; // nút thoát khung chat nhỏ
};

// Bấm nút gửi, ghi âm không được lấy con trỏ khỏi ô nhập: nếu không, điện thoại sẽ tự hạ bàn phím xuống
const keepFocus = (e: { preventDefault: () => void }) => e.preventDefault();

export default function ThreadPane({ c, variant, onBack, onToggleInfo, onNavigate, onClose }: Props) {
  const { user } = useAuth();
  const { current } = useOrg();
  const navigate = useNavigate();
  const conv = c.activeConv;

  const [profileOf, setProfileOf] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [reply, setReply] = useState<ChatMessage | null>(null);
  const [showPins, setShowPins] = useState(false);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const q = useDebouncedValue(query.trim(), 350);
  const [results, setResults] = useState<SearchResult[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const voice = useVoiceRecorder();
  const textInput = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const keepScroll = useRef(false);

  // Đổi hội thoại thì xóa nội dung đang soạn
  useEffect(() => {
    setText('');
    setReply(null);
    setShowPins(false);
    setSearching(false);
    setQuery('');
  }, [c.activeId]);

  // Mở hội thoại hoặc chọn trả lời thì con trỏ nằm sẵn ở ô nhập
  useEffect(() => {
    textInput.current?.focus();
  }, [c.activeId, reply]);

  useEffect(() => {
    if (keepScroll.current) {
      keepScroll.current = false;
      return;
    }
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [c.messages.length, c.assistant.messages.length, c.assistant.sending, c.activeId]);

  useEffect(() => {
    if (!searching || q.length < 2 || !conv) {
      setResults([]);
      return;
    }
    const controller = new AbortController();
    searchMessages(q, conv.id, controller.signal)
      .then(setResults)
      .catch(() => setResults([]));
    return () => controller.abort();
  }, [q, searching, conv]);

  if (!user) return null;
  const myId = user.id;

  // ===== Trợ lý =====
  if (c.isAssistant) {
    const a = c.assistant;
    const submitAssistant = (e: FormEvent) => {
      e.preventDefault();
      if (a.sending) return;
      const t = text;
      setText('');
      void a.send(t);
      textInput.current?.focus();
    };
    return (
      <>
        <div className="chat-head">
          {onBack ? (
            <button type="button" aria-label="Quay lại" onClick={onBack}>
              <ArrowLeft size={18} />
            </button>
          ) : (
            <span className="chat-assistant-avatar chat-assistant-avatar--sm">
              <Bot size={18} />
            </span>
          )}
          <span
            className={`chat-head-title ${variant === 'panel' ? 'chat-head-title--link' : ''}`}
            onClick={() => {
              if (variant !== 'panel') return;
              onNavigate?.();
              navigate('/chat?assistant=1');
            }}
          >
            <strong>Trợ lý TryTask</strong>
            <small>Trả lời tức thì, chỉ dựa trên dữ liệu của bạn</small>
          </span>
          {onClose ? (
            <button type="button" aria-label="Đóng khung chat" onClick={onClose}>
              <X size={18} />
            </button>
          ) : (
            <span />
          )}
        </div>
        <div className="chat-messages" role="log" aria-live="polite">
          {a.messages.map((m) => (
            <div key={m.id} className={`chat-msg ${m.role === 'user' ? 'chat-msg--mine' : ''}`}>
              <div className="chat-bubble">
                <div className="chat-text">{m.text}</div>
                {m.action && (
                  <button
                    type="button"
                    className="chat-action"
                    onClick={() => {
                      onNavigate?.();
                      if (m.action) navigate(m.action.to);
                    }}
                  >
                    {m.action.label}
                  </button>
                )}
              </div>
            </div>
          ))}
          {a.sending && (
            <div className="chat-msg">
              <div className="chat-bubble chat-typing">Đang trả lời...</div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>
        <div className="chat-chips">
          {a.suggestions.map((s) => (
            <button key={s} type="button" disabled={a.sending} onClick={() => void a.send(s)}>
              {s}
            </button>
          ))}
        </div>
        <form className="chat-form" onSubmit={submitAssistant}>
          <input
            className="input"
            aria-label="Câu hỏi cho trợ lý"
            placeholder="Nhập câu hỏi..."
            maxLength={300}
            ref={textInput}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <button type="submit" className="chat-send" aria-label="Gửi" disabled={a.sending || text.trim() === ''} onMouseDown={keepFocus}>
            <Send size={18} />
          </button>
        </form>
      </>
    );
  }

  if (!conv) return null;
  const isGroup = conv.type === 'GROUP';
  const canModerate = isGroup && (conv.createdById === myId || !!current?.isOwner);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (body === '' || c.sending) return;
    // Giữ con trỏ (và bàn phím trên điện thoại) ở ô nhập ngay trong lúc bấm gửi, không đợi gửi xong
    textInput.current?.focus();
    if (await c.send(body, reply?.id)) {
      setText('');
      setReply(null);
    }
    textInput.current?.focus();
  };

  const jumpTo = (id: string) => {
    setSearching(false);
    setShowPins(false);
    setTimeout(() => document.getElementById(`msg-${id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
  };

  return (
    <>
      <div className="chat-head">
        {onBack && (
          <button type="button" aria-label="Quay lại" onClick={onBack}>
            <ArrowLeft size={18} />
          </button>
        )}
        <span
          className={`chat-head-title ${conv.type === 'DIRECT' && conv.peerUserId ? 'chat-head-title--link' : ''}`}
          onClick={() => conv.type === 'DIRECT' && conv.peerUserId && setProfileOf(conv.peerUserId)}
        >
          <strong>{conv.name}</strong>
          <small>{isGroup ? `${conv.memberCount} thành viên` : conv.online ? 'Đang trực tuyến' : 'Ngoại tuyến'}</small>
        </span>
        <span className="chat-head-actions">
          {conv.type === 'DIRECT' && conv.peerUserId && (
            <>
              <button type="button" aria-label="Gọi thoại" onClick={() => void c.call.start(conv.id, conv.peerUserId!, conv.name, false)}>
                <Phone size={18} />
              </button>
              <button type="button" aria-label="Gọi video" onClick={() => void c.call.start(conv.id, conv.peerUserId!, conv.name, true)}>
                <Video size={18} />
              </button>
            </>
          )}
          {onClose && (
            <button type="button" aria-label="Đóng khung chat" onClick={onClose}>
              <X size={18} />
            </button>
          )}
          {variant === 'page' && (
            <>
              <button type="button" aria-label="Tìm trong hội thoại" onClick={() => setSearching((v) => !v)}>
                <Search size={18} />
              </button>
              <button type="button" aria-label="Thông tin hội thoại" onClick={onToggleInfo}>
                <Info size={18} />
              </button>
            </>
          )}
        </span>
      </div>

      {searching && (
        <div className="chat-thread-search">
          <input
            autoFocus
            placeholder="Tìm trong hội thoại này..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button type="button" aria-label="Đóng tìm kiếm" onClick={() => setSearching(false)}>
            <X size={16} />
          </button>
          {q.length >= 2 && (
            <div className="chat-thread-results">
              {results.length === 0 && <div className="chat-empty">Không có tin nhắn nào khớp.</div>}
              {results.map((r) => (
                <button key={r.id} type="button" onClick={() => jumpTo(r.id)}>
                  <strong>{r.senderName}</strong> <small>{timeText(r.createdAt)}</small>
                  <span>{r.body}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {c.pins.length > 0 && (
        <div className="chat-pins">
          <button type="button" className="chat-pins-bar" onClick={() => setShowPins((v) => !v)}>
            <Pin size={14} /> {c.pins.length} tin nhắn đã ghim {showPins ? '▲' : '▼'}
          </button>
          {showPins && (
            <div className="chat-pins-list">
              {c.pins.map((p) => (
                <div key={p.id} className="chat-pin-item">
                  <button type="button" onClick={() => jumpTo(p.id)}>
                    <strong>{p.senderName}</strong>
                    <span>{previewText(p)}</span>
                  </button>
                  <button type="button" aria-label="Bỏ ghim" onClick={() => void c.pin(p.id)}>
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="chat-messages" role="log">
        {c.hasMore && (
          <button
            type="button"
            className="chat-older"
            onClick={() => {
              keepScroll.current = true;
              void c.loadOlder();
            }}
          >
            Xem tin nhắn cũ hơn
          </button>
        )}
        {c.messages.map((m) => (
          <MessageItem
            key={m.id}
            m={m}
            mine={m.senderId === myId}
            isGroup={isGroup}
            senderAvatarUrl={conv.members.find((x) => x.userId === m.senderId)?.avatarUrl ?? null}
            canModerate={canModerate}
            onReply={setReply}
            onReact={(id, emoji) => void c.react(id, emoji)}
            onPin={(id) => void c.pin(id)}
            onEdit={c.edit}
            onRecall={(id) => void c.recall(id)}
          />
        ))}
        <div ref={bottomRef} />
      </div>

      {voice.error && <div className="chat-error">{voice.error}</div>}
      {(c.error || c.call.error) && <div className="chat-error">{c.error ?? c.call.error}</div>}

      {reply && (
        <div className="chat-replying">
          <span>
            Đang trả lời <strong>{reply.senderName}</strong>: {previewText(reply).slice(0, 80)}
          </span>
          <button type="button" aria-label="Hủy trả lời" onClick={() => setReply(null)}>
            <X size={14} />
          </button>
        </div>
      )}

      <form className="chat-form" onSubmit={submit}>
        <input
          ref={fileInput}
          type="file"
          accept={ACCEPT}
          hidden
          onChange={(e) => {
            void c.attach(e.target.files?.[0]).then(() => textInput.current?.focus());
            e.target.value = '';
          }}
        />
        <button type="button" className="chat-attach" aria-label="Đính kèm tệp" onClick={() => fileInput.current?.click()} disabled={c.sending}>
          <Paperclip size={18} />
        </button>
        <input
          className="input"
          placeholder="Nhập tin nhắn..."
          maxLength={4000}
          enterKeyHint="send"
          ref={textInput}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {voice.recording ? (
          <>
            <span className="chat-rec-time">● {Math.floor(voice.seconds / 60)}:{String(voice.seconds % 60).padStart(2, '0')}</span>
            <button type="button" className="chat-attach" aria-label="Hủy ghi âm" onClick={voice.cancel}>
              <X size={18} />
            </button>
            <button type="button" className="chat-send" aria-label="Gửi tin nhắn thoại" onClick={() => void voice.stop().then((f) => f && c.attach(f))}>
              <Send size={18} />
            </button>
          </>
        ) : text.trim() === '' && voice.supported ? (
          <button type="button" className="chat-send" aria-label="Ghi âm" disabled={c.sending} onMouseDown={keepFocus} onClick={() => void voice.start()}>
            <Mic size={18} />
          </button>
        ) : (
          <button type="submit" className="chat-send" aria-label="Gửi" disabled={c.sending || text.trim() === ''} onMouseDown={keepFocus}>
            <Send size={18} />
          </button>
        )}
      </form>
      {profileOf && <PersonModal personId={profileOf} onClose={() => setProfileOf(null)} />}
    </>
  );
}
