import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Paperclip, Send, X } from 'lucide-react';
import { apiDownload } from '../api/http';
import type { ChatFile, ChatMessage } from '../api/support';

const MAX_FILE = 25 * 1024 * 1024;
const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];

type Props = {
  resetKey: string; // đổi khi sang cuộc chat khác
  load: () => Promise<ChatMessage[]>;
  send: (body: string, file?: File | null) => Promise<void>;
  isMine: (m: ChatMessage) => boolean;
};

function formatSize(n: number): string {
  return n >= 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

// Thu nhỏ ảnh (tối đa 1600px) trước khi gửi cho nhẹ
async function shrinkImage(file: File): Promise<File> {
  if (file.type === 'image/gif') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 1_500_000) return file;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (!blob) return file;
    return new File([blob], `${file.name.replace(/\.\w+$/, '')}.jpg`, { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

// Ảnh/video tải kèm đăng nhập (thẻ img không tự gửi được token) rồi hiện từ bộ nhớ trình duyệt
function ChatMedia({ id, file }: { id: string; file: ChatFile }) {
  const isImage = file.type.startsWith('image/');
  const [url, setUrl] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>(isImage ? 'loading' : 'idle');

  useEffect(() => {
    if (!isImage) return;
    let alive = true;
    let objectUrl: string | null = null;
    apiDownload(`/support/files/${id}`)
      .then((blob) => {
        if (!alive) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
        setState('idle');
      })
      .catch(() => {
        if (alive) setState('failed');
      });
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id, isImage]);

  useEffect(() => {
    if (isImage || !url) return;
    return () => URL.revokeObjectURL(url);
  }, [url, isImage]);

  const loadVideo = () => {
    setState('loading');
    apiDownload(`/support/files/${id}`)
      .then((blob) => {
        setUrl(URL.createObjectURL(blob));
        setState('idle');
      })
      .catch(() => setState('failed'));
  };

  if (state === 'failed') return <div className="chat-media chat-media--note">Không tải được tệp.</div>;

  if (isImage) {
    return (
      <div className="chat-media">
        {url ? (
          <a href={url} target="_blank" rel="noreferrer">
            <img src={url} alt={file.name} />
          </a>
        ) : (
          <div className="chat-media--note">Đang tải ảnh...</div>
        )}
      </div>
    );
  }

  return (
    <div className="chat-media">
      {url ? (
        <video controls src={url} />
      ) : (
        <button type="button" className="btn-outline" onClick={loadVideo} disabled={state === 'loading'}>
          {state === 'loading' ? 'Đang tải video...' : `▶ Xem video (${formatSize(file.size)})`}
        </button>
      )}
    </div>
  );
}

// Khung chat: tự tải tin mới mỗi 4 giây, gửi được chữ, ảnh, video
export default function ChatBox({ resetKey, load, send, isMine }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadRef = useRef(load);
  const listRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadRef.current = load;
  });

  useEffect(() => {
    let cancelled = false;
    const tick = () =>
      loadRef
        .current()
        .then((list) => {
          if (!cancelled) setMessages(list);
        })
        .catch(() => {});
    tick();
    const timer = setInterval(tick, 4000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [resetKey]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const onPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    e.target.value = '';
    if (!picked) return;
    let chosen: File | null = null;
    if (picked.type.startsWith('image/')) chosen = await shrinkImage(picked);
    else if (VIDEO_TYPES.includes(picked.type)) chosen = picked;
    else {
      setError('Chỉ gửi được ảnh (JPG, PNG, WEBP, GIF) hoặc video (MP4, WEBM, MOV).');
      return;
    }
    if (chosen.size > MAX_FILE) {
      setError('Tệp tối đa 25 MB.');
      return;
    }
    setFile(chosen);
    setError(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body && !file) return;
    setSending(true);
    try {
      await send(body, file);
      setText('');
      setFile(null);
      setError(null);
      setMessages(await load());
    } catch {
      setError('Không gửi được tin nhắn. Vui lòng thử lại.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="chat-box">
      <div className="chat-list" ref={listRef}>
        {messages.length === 0 && <div className="chat-empty">Chưa có tin nhắn nào. Hãy bắt đầu cuộc trò chuyện.</div>}
        {messages.map((m) => (
          <div key={m.id} className={`chat-msg ${isMine(m) ? 'chat-msg--mine' : ''}`}>
            {m.file && <ChatMedia id={m.id} file={m.file} />}
            {m.body && <div className="chat-bubble">{m.body}</div>}
            <div className="chat-time">{new Date(m.createdAt).toLocaleString('vi-VN')}</div>
          </div>
        ))}
      </div>

      {error && <div className="admin-error" style={{ margin: '0 12px' }}>{error}</div>}

      {file && (
        <div className="chat-file-chip">
          <span>
            {file.type.startsWith('video/') ? '🎬' : '🖼️'} {file.name} ({formatSize(file.size)})
          </span>
          <button type="button" className="icon-btn" onClick={() => setFile(null)} aria-label="Bỏ tệp">
            <X size={16} />
          </button>
        </div>
      )}

      <form className="chat-form" onSubmit={submit}>
        <input
          ref={fileRef}
          type="file"
          hidden
          accept="image/*,video/mp4,video/webm,video/quicktime"
          onChange={onPick}
        />
        <button
          type="button"
          className="icon-btn"
          onClick={() => fileRef.current?.click()}
          disabled={sending}
          aria-label="Đính kèm ảnh hoặc video"
          title="Đính kèm ảnh hoặc video"
        >
          <Paperclip size={20} />
        </button>
        <input
          className="input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={2000}
          placeholder="Nhập tin nhắn..."
          disabled={sending}
        />
        <button className="btn-primary chat-send" type="submit" disabled={sending || (!text.trim() && !file)} aria-label="Gửi">
          <Send size={16} />
        </button>
      </form>
    </div>
  );
}