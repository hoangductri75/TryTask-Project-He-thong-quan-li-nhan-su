import { useCallback, useEffect, useRef, useState } from 'react';
import { askAssistant } from '../../api/assistant';
import { ApiError } from '../../api/http';

export type AssistantMsg = {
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

type Saved = { messages: AssistantMsg[]; suggestions: string[] };

function load(key: string): Saved | null {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}

// Hội thoại với Trợ lý (hỏi đáp về lương, phép, công việc). Lưu tạm trong phiên trình duyệt để chuyển trang không mất.
export function useAssistantChat(userId: string | undefined) {
  const key = `trytask.assistant.${userId ?? ''}`;
  const [messages, setMessages] = useState<AssistantMsg[]>(
    () => load(key)?.messages ?? [{ id: 0, role: 'bot', text: GREETING }],
  );
  const [suggestions, setSuggestions] = useState<string[]>(() => load(key)?.suggestions ?? START_SUGGESTIONS);
  const [sending, setSending] = useState(false);
  const nextId = useRef(Math.max(1, ...messages.map((m) => m.id + 1)));

  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify({ messages: messages.slice(-60), suggestions }));
    } catch {
      // Không lưu được cũng không sao
    }
  }, [key, messages, suggestions]);

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (text === '' || sending) return;
      setMessages((prev) => [...prev, { id: nextId.current++, role: 'user', text }]);
      setSending(true);
      try {
        const result = await askAssistant(text);
        setMessages((prev) => [...prev, { id: nextId.current++, role: 'bot', text: result.reply, action: result.action }]);
        setSuggestions(result.suggestions);
      } catch (err) {
        const message =
          err instanceof ApiError && err.status === 429
            ? 'Bạn hỏi hơi nhanh, vui lòng thử lại sau ít phút.'
            : 'Trợ lý đang gặp sự cố, vui lòng thử lại sau.';
        setMessages((prev) => [...prev, { id: nextId.current++, role: 'bot', text: message }]);
      } finally {
        setSending(false);
      }
    },
    [sending],
  );

  return { messages, suggestions, sending, send };
}
