import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Maximize2, MessageSquare, X } from 'lucide-react';
import { useAuth } from '../../auth/useAuth';
import { useOrg } from '../../org/useOrg';
import CallOverlay from './CallOverlay';
import InfoPanel from './InfoPanel';
import ListPane from './ListPane';
import PickerPane from './PickerPane';
import ThreadPane from './ThreadPane';
import { useKeyboardViewport } from './useKeyboardViewport';
import { useDraggablePanel } from './useDraggablePanel';
import { useChatController } from './useChatController';
import './ChatWidget.css';
import './ChatApp.css';

type Mode = 'main' | 'new' | 'group';

// Khung chat dùng chung: bong bóng nhỏ ở góc màn hình (variant "panel") và trang Tin nhắn toàn màn hình (variant "page")
export default function ChatApp({ variant }: { variant: 'panel' | 'page' }) {
  const { user } = useAuth();
  const { current } = useOrg();
  const orgId = current?.id ?? null;
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>('main');
  const [info, setInfo] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const fabRef = useRef<HTMLButtonElement>(null);
  useKeyboardViewport(variant === 'page' || open);
  const drag = useDraggablePanel(panelRef, variant === 'panel' && open);
  const c = useChatController({ userId: user?.id, orgId, visible: variant === 'page' || open });

  // Nút Trợ lý ở thanh trên mở khung chat (hoặc trang Tin nhắn) và chọn sẵn Trợ lý
  const { openAssistant } = c;
  useEffect(() => {
    const onOpen = () => {
      if (variant === 'panel') setOpen(true);
      setMode('main');
      openAssistant();
    };
    window.addEventListener('trytask:open-assistant', onOpen);
    return () => window.removeEventListener('trytask:open-assistant', onOpen);
  }, [variant, openAssistant]);

  // Bấm "Nhắn tin" ở hồ sơ đồng nghiệp: mở khung chat và vào thẳng cuộc trò chuyện riêng
  const { startDirect } = c;
  useEffect(() => {
    const onChat = (e: Event) => {
      const userId = (e as CustomEvent<{ userId?: string }>).detail?.userId;
      if (!userId) return;
      if (variant === 'panel') setOpen(true);
      setMode('main');
      void startDirect(userId);
    };
    window.addEventListener('trytask:open-chat', onChat);
    return () => window.removeEventListener('trytask:open-chat', onChat);
  }, [variant, startDirect]);

  // Vào thẳng /chat?assistant=1 thì mở sẵn Trợ lý
  useEffect(() => {
    if (variant === 'page' && new URLSearchParams(window.location.search).get('assistant') === '1') openAssistant();
  }, [variant, openAssistant]);

  useEffect(() => {
    if (variant !== 'panel' || !open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [variant, open]);

  // Bấm hoặc chạm ra ngoài khung chat nhỏ thì đóng lại
  useEffect(() => {
    if (variant !== 'panel' || !open) return;
    const onOutside = (e: MouseEvent | TouchEvent) => {
      const t = e.target as Element | null;
      if (!t) return;
      if (panelRef.current?.contains(t) || fabRef.current?.contains(t)) return;
      // Cuộc gọi, hộp thoại và hộp xác nhận không tính là "bên ngoài"
      if (t.closest('.call-overlay, dialog, .modal')) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
    };
  }, [variant, open]);

  if (!user || !orgId) return null;

  const overlay = c.call.call && (
    <CallOverlay
      call={c.call.call}
      localStream={c.call.localStream}
      remoteStream={c.call.remoteStream}
      muted={c.call.muted}
      cameraOff={c.call.cameraOff}
      onAccept={() => void c.call.accept()}
      onReject={c.call.reject}
      onHangup={c.call.hangup}
      onToggleMute={c.call.toggleMute}
      onToggleCamera={c.call.toggleCamera}
    />
  );

  const hasThread = c.activeId !== null;

  // ===== Trang toàn màn hình: hai cột (danh sách | hội thoại) và cột thông tin tùy chọn =====
  if (variant === 'page') {
    return (
      <>
        <div className={`chat-page ${hasThread ? 'chat-page--thread' : ''} ${info && c.activeConv ? 'chat-page--info' : ''}`}>
          <section className="chat-col chat-col--list" aria-label="Danh sách hội thoại">
            {mode === 'main' ? (
              <ListPane c={c} onNew={() => setMode('new')} onGroup={() => setMode('group')} />
            ) : (
              <PickerPane c={c} mode={mode} onBack={() => setMode('main')} />
            )}
          </section>

          <section className="chat-col chat-col--thread" aria-label="Hội thoại">
            {hasThread ? (
              <ThreadPane c={c} variant="page" onBack={c.closeThread} onToggleInfo={() => setInfo((v) => !v)} />
            ) : (
              <div className="chat-blank">
                <MessageSquare size={44} />
                <h2>Tin nhắn</h2>
              </div>
            )}
          </section>

          {info && c.activeConv && <InfoPanel c={c} onClose={() => setInfo(false)} />}
        </div>
        {overlay}
      </>
    );
  }

  // ===== Bong bóng nhỏ =====
  return (
    <>
      <button
        ref={fabRef}
        type="button"
        className="chat-fab"
        aria-label={open ? 'Đóng chat' : 'Mở chat'}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? <X size={24} /> : <MessageSquare size={24} />}
        {!open && c.unreadTotal > 0 && <span className="chat-badge">{c.unreadTotal > 99 ? '99+' : c.unreadTotal}</span>}
      </button>

      {open && (
        <section className="chat-panel" aria-label="Chat nội bộ" ref={panelRef} style={drag.style} {...drag.handlers}>
          {mode !== 'main' ? (
            <PickerPane c={c} mode={mode} onBack={() => setMode('main')} />
          ) : hasThread ? (
            <ThreadPane c={c} variant="panel" onBack={c.closeThread} onNavigate={() => setOpen(false)} onClose={() => setOpen(false)} />
          ) : (
            <>
              <ListPane c={c} onNew={() => setMode('new')} onGroup={() => setMode('group')} onClose={() => setOpen(false)} />
              <Link to="/chat" className="chat-expand" onClick={() => setOpen(false)}>
                <Maximize2 size={14} /> Mở trang Tin nhắn
              </Link>
            </>
          )}
        </section>
      )}

      {overlay}
    </>
  );
}
