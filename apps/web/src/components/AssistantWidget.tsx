import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { MessageCircle, Send, X } from 'lucide-react';
import { askAssistant } from '../api/assistant';
import { ApiError } from '../api/http';
import { useAuth } from '../auth/useAuth';
import './AssistantWidget.css';

type ChatMessage = {
  id: number;
  role: 'bot' | 'user';
  text: string;
  action?: { label: string; to: string };
};

const GREETING =
  'Xin chào! Mình là Trợ lý TryTask. Bạn có thể hỏi về ngày phép, chấm công, đơn nghỉ hoặc cách dùng hệ thống.';

const START_SUGGESTIONS = [
  'Tôi còn mấy ngày phép?',
  'Hôm nay tôi đã chấm công chưa?',
  'Đơn nghỉ của tôi duyệt chưa?',
  'Xin nghỉ phép thế nào?',
];

function AssistantChat() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([{ id: 0, role: 'bot', text: GREETING }]);
  const [suggestions, setSuggestions] = useState<string[]>(START_SUGGESTIONS);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const nextId = useRef(1);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Luôn cuộn xuống tin mới nhất
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [messages, sending, open]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // Phím Esc đóng khung chat
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const send = async (raw: string) => {
    const text = raw.trim();
    if (text === '' || sending) return;

    const userId = nextId.current++;
    setMessages((prev) => [...prev, { id: userId, role: 'user', text }]);
    setInput('');
    setSending(true);

    try {
      const result = await askAssistant(text);
      const botId = nextId.current++;
      setMessages((prev) => [
        ...prev,
        { id: botId, role: 'bot', text: result.reply, action: result.action },
      ]);
      setSuggestions(result.suggestions);
    } catch (err) {
      const message =
        err instanceof ApiError && err.status === 429
          ? 'Bạn hỏi hơi nhanh, vui lòng thử lại sau ít phút.'
          : 'Trợ lý đang gặp sự cố, vui lòng thử lại sau.';
      const errorId = nextId.current++;
      setMessages((prev) => [...prev, { id: errorId, role: 'bot', text: message }]);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void send(input);
  };

  return (
    <>
      <button
        className="assistant-fab"
        aria-label={open ? 'Đóng trợ lý' : 'Mở trợ lý TryTask'}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? <X size={24} /> : <MessageCircle size={24} />}
      </button>

      {open && (
        <section className="assistant-panel" aria-label="Trợ lý TryTask">
          <div className="assistant-head">
            <span>Trợ lý TryTask</span>
            <button className="assistant-close" aria-label="Đóng" onClick={() => setOpen(false)}>
              <X size={18} />
            </button>
          </div>

          <div className="assistant-messages" role="log" aria-live="polite">
            {messages.map((m) => (
              <div key={m.id} className={`assistant-bubble assistant-bubble--${m.role}`}>
                {m.text}
                {m.action && (
                  <button
                    className="assistant-action"
                    onClick={() => {
                      const to = m.action?.to;
                      setOpen(false);
                      if (to) navigate(to);
                    }}
                  >
                    {m.action.label}
                  </button>
                )}
              </div>
            ))}
            {sending && (
              <div className="assistant-bubble assistant-bubble--bot assistant-typing">
                Đang trả lời...
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <div className="assistant-chips">
            {suggestions.map((s) => (
              <button key={s} className="assistant-chip" disabled={sending} onClick={() => void send(s)}>
                {s}
              </button>
            ))}
          </div>

          <form className="assistant-form" onSubmit={handleSubmit}>
            <input
              ref={inputRef}
              className="input"
              aria-label="Câu hỏi cho trợ lý"
              placeholder="Nhập câu hỏi..."
              maxLength={300}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={sending}
            />
            <button className="assistant-send" type="submit" aria-label="Gửi" disabled={sending || input.trim() === ''}>
              <Send size={18} />
            </button>
          </form>

          <div className="assistant-note">
            Trợ lý theo kịch bản, chỉ trả lời các nội dung được hỗ trợ. Dữ liệu cá nhân chỉ của riêng bạn.
          </div>
        </section>
      )}
    </>
  );
}

// Chỉ hiện khi đã đăng nhập. "key" theo người dùng để đổi tài khoản thì lịch sử trò chuyện bị xóa.
export default function AssistantWidget() {
  const { user } = useAuth();
  if (!user) return null;
  return <AssistantChat key={user.id} />;
}
