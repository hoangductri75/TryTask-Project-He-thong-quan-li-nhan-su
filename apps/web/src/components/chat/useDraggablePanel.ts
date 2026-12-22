import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react';

const KEY = 'trytask:chat-pos';

type Pos = { left: number; top: number };

function load(): Pos | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<Pos>;
    return typeof p.left === 'number' && typeof p.top === 'number' ? { left: p.left, top: p.top } : null;
  } catch {
    return null;
  }
}

function save(p: Pos | null) {
  try {
    if (p) localStorage.setItem(KEY, JSON.stringify(p));
    else localStorage.removeItem(KEY);
  } catch {
    // Không lưu được vị trí cũng không sao
  }
}

// Giữ khung chat nằm trọn trong màn hình
function clamp(p: Pos, el: HTMLElement): Pos {
  const maxLeft = Math.max(0, window.innerWidth - el.offsetWidth);
  const maxTop = Math.max(0, window.innerHeight - el.offsetHeight);
  return { left: Math.min(Math.max(0, p.left), maxLeft), top: Math.min(Math.max(0, p.top), maxTop) };
}

// Kéo khung chat nhỏ đến bất kỳ đâu bằng thanh tiêu đề (chuột hoặc ngón tay); nhấp đúp thanh tiêu đề để trả về góc cũ
export function useDraggablePanel(ref: RefObject<HTMLElement | null>, active: boolean) {
  const [pos, setPosState] = useState<Pos | null>(load);
  const [wide, setWide] = useState(() => window.innerWidth >= 900);
  const drag = useRef<{ dx: number; dy: number; sx: number; sy: number; moved: boolean } | null>(null);
  const posRef = useRef<Pos | null>(pos);
  // Cập nhật cùng lúc state (để vẽ) và ref (để đọc trong các hàm xử lý sự kiện)
  const setPos = (p: Pos | null) => {
    posRef.current = p;
    setPosState(p);
  };

  // Màn hình đổi kích thước (hoặc mở lại khung): kéo vị trí đã lưu về trong màn hình
  useEffect(() => {
    if (!active) return;
    const fit = () => {
      setWide(window.innerWidth >= 900);
      const el = ref.current;
      const p = posRef.current;
      if (!el || !p) return;
      const next = clamp(p, el);
      if (next.left !== p.left || next.top !== p.top) setPos(next);
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [active, ref]);

  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    const el = ref.current;
    const target = e.target as Element;
    if (window.innerWidth < 900) return;
    if (!el || !target.closest('.chat-head') || target.closest('button, a, input, select, textarea')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const r = el.getBoundingClientRect();
    drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top, sx: e.clientX, sy: e.clientY, moved: false };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    const el = ref.current;
    if (!d || !el) return;
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 5) return;
      d.moved = true;
      // Chỉ bắt con trỏ khi thật sự kéo, để cú nhấp bình thường vẫn hoạt động
      el.setPointerCapture(e.pointerId);
    }
    setPos(clamp({ left: e.clientX - d.dx, top: e.clientY - d.dy }, el));
  };

  const end = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    drag.current = null;
    const el = ref.current;
    if (!d || !el) return;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    if (!d.moved) return;
    save(posRef.current);
    // Thả tay xong không tính là một cú nhấp vào tiêu đề
    const stop = (ev: Event) => {
      ev.stopPropagation();
      ev.preventDefault();
    };
    window.addEventListener('click', stop, { capture: true, once: true });
    window.setTimeout(() => window.removeEventListener('click', stop, true), 60);
  };

  const onDoubleClick = (e: ReactMouseEvent<HTMLElement>) => {
    const target = e.target as Element;
    if (!target.closest('.chat-head') || target.closest('button, a, input, select, textarea')) return;
    setPos(null);
    save(null);
  };

  const style: CSSProperties | undefined = pos && wide
    ? { left: pos.left, top: pos.top, right: 'auto', bottom: 'auto' }
    : undefined;

  return {
    style,
    handlers: { onPointerDown, onPointerMove, onPointerUp: end, onPointerCancel: end, onDoubleClick },
  };
}
