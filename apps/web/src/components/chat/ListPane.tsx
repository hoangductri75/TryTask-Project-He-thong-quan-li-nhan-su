import { useEffect, useState } from 'react';
import { Bot, Plus, Search, Users, X } from 'lucide-react';
import { searchMessages } from '../../api/chat';
import type { SearchResult } from '../../api/chat';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import Avatar from '../Avatar';
import { previewText, timeText } from './MessageItem';
import type { useChatController } from './useChatController';
import { ASSISTANT_ID } from './useChatController';

type Controller = ReturnType<typeof useChatController>;

type Props = {
  c: Controller;
  onNew: () => void;
  onGroup: () => void;
  onOpened?: () => void;
  onClose?: () => void; // nút thoát khung chat nhỏ
};

// Danh sách hội thoại: Trợ lý ghim trên cùng, tìm kiếm theo tên hội thoại và theo nội dung tin nhắn
export default function ListPane({ c, onNew, onGroup, onOpened, onClose }: Props) {
  const [query, setQuery] = useState('');
  const q = useDebouncedValue(query.trim(), 350);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (q.length < 2) {
      setResults([]);
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    searchMessages(q, undefined, controller.signal)
      .then(setResults)
      .catch(() => setResults([]))
      .finally(() => setSearching(false));
    return () => controller.abort();
  }, [q]);

  const lower = query.trim().toLowerCase();
  const list = c.conversations.filter((x) => x.name.toLowerCase().includes(lower));
  const showAssistant = 'trợ lý'.includes(lower) || 'tro ly'.includes(lower) || lower === '';

  return (
    <>
      <div className="chat-head">
        <strong>Tin nhắn</strong>
        <span className="chat-head-actions">
          {c.canGroup && (
            <button type="button" aria-label="Tạo nhóm" onClick={onGroup}>
              <Users size={18} />
            </button>
          )}
          <button type="button" aria-label="Tin nhắn mới" onClick={onNew}>
            <Plus size={18} />
          </button>
          {onClose && (
            <button type="button" aria-label="Đóng khung chat" onClick={onClose}>
              <X size={18} />
            </button>
          )}
        </span>
      </div>

      <div className="chat-searchbar">
        <Search size={15} />
        <input
          placeholder="Tìm hội thoại hoặc tin nhắn..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Tìm hội thoại hoặc tin nhắn"
        />
      </div>

      <div className="chat-list">
        {showAssistant && (
          <button
            type="button"
            className={`chat-item ${c.activeId === ASSISTANT_ID ? 'chat-item--active' : ''}`}
            onClick={() => {
              c.openAssistant();
              onOpened?.();
            }}
          >
            <span className="chat-assistant-avatar">
              <Bot size={20} />
            </span>
            <span className="chat-item-main">
              <span className="chat-item-top">
                <strong>Trợ lý TryTask</strong>
                <small className="chat-pinned-tag">Ghim</small>
              </span>
              <span className="chat-item-sub">Hỏi về ngày phép, chấm công, lương, công việc...</span>
            </span>
          </button>
        )}

        {list.map((x) => (
          <button
            key={x.id}
            type="button"
            className={`chat-item ${c.activeId === x.id ? 'chat-item--active' : ''}`}
            onClick={() => {
              void c.openConversation(x);
              onOpened?.();
            }}
          >
            <Avatar name={x.name} url={x.avatarUrl} size={40} />
            <span className="chat-item-main">
              <span className="chat-item-top">
                <strong>{x.name}</strong>
                <small>{timeText(x.lastMessageAt)}</small>
              </span>
              <span className="chat-item-sub">{previewText(x.lastMessage)}</span>
            </span>
            {x.unread > 0 && <span className="chat-badge chat-badge--inline">{x.unread}</span>}
          </button>
        ))}

        {c.conversations.length === 0 && lower === '' && (
          <div className="chat-empty">Chưa có cuộc trò chuyện. Bấm dấu + để nhắn cho đồng nghiệp.</div>
        )}

        {q.length >= 2 && (
          <div className="chat-results">
            <div className="chat-section-title">Tin nhắn khớp</div>
            {searching && <div className="chat-empty">Đang tìm...</div>}
            {!searching && results.length === 0 && <div className="chat-empty">Không có tin nhắn nào khớp.</div>}
            {results.map((r) => (
              <button
                key={r.id}
                type="button"
                className="chat-item"
                onClick={() => {
                  const conv = c.conversations.find((x) => x.id === r.conversationId);
                  if (conv) {
                    void c.openConversation(conv);
                    onOpened?.();
                  }
                }}
              >
                <span className="chat-item-main">
                  <span className="chat-item-top">
                    <strong>{r.conversationName}</strong>
                    <small>{timeText(r.createdAt)}</small>
                  </span>
                  <span className="chat-item-sub">
                    {r.senderName ? `${r.senderName}: ` : ''}
                    {r.body}
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
