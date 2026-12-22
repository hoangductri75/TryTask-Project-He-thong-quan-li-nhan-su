import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react';

const POS_KEY = 'trytask:chat-pos';
const SIZE_KEY = 'trytask:chat-size';
const WIDE = 900; // từ chiều rộng này trở lên mới cho kéo và đổi cỡ (điện thoại: khung đã phủ gần hết màn hình)
const MIN_W = 320;
const MIN_H = 360;
const EDGE = 8;

type Pos = { left: number; top: number };
type Size = { w: number; h: number };

function load<T>(key: string, ok: (v: Partial<T>) => boolean): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<T>;
    return ok(v) ? (v as T) : null;
  } catch {
    return null;
  }
}

function save(key: string, value: unknown) {
  try {
    if (value) localStorage.setItem(key, JSON.stringify(value));
    else localStorage.removeItem(key);
  } catch {
    // Không lưu được cũng không sao
  }
}

const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);

// Giữ khung chat nằm trọn trong màn hình
function clampPos(p: Pos, el: HTMLElement): Pos {
  const maxLeft = Math.max(0, window.innerWidth - el.offsetWidth);
  const maxTop = Math.max(0, window.innerHeight - el.offsetHeight);
  return { left: Math.min(Math.max(0, p.left), maxLeft), top: Math.min(Math.max(0, p.top), maxTop) };
}

// Khung chat nhỏ: kéo bằng thanh tiêu đề, đổi cỡ (phóng to, thu nhỏ) bằng góc trên bên trái.
// Nhấp đúp thanh tiêu đề để trả về vị trí và cỡ ban đầu.
export function useDraggablePanel(ref: RefObject<HTMLElement | null>, active: boolean) {
  const [pos, setPosState] = useState<Pos | null>(() => load<Pos>(POS_KEY, (v) => num(v.left) && num(v.top)));
  const [size, setSizeState] = useState<Size | null>(() => load<Size>(SIZE_KEY, (v) => num(v.w) && num(v.h)));
  const [wide, setWide] = useState(() => window.innerWidth >= WIDE);
  const posRef = useRef<Pos | null>(pos);
  const sizeRef = useRef<Size | null>(size);
  const drag = useRef<{ dx: number; dy: number; sx: number; sy: number; moved: boolean } | null>(null);
  const resize = useRef<{ right: number; bottom: number } | null>(null);

  // Cập nhật cùng lúc state (để vẽ) và ref (để đọc trong các hàm xử lý sự kiện)
  const setPos = (p: Pos | null) => {
    posRef.current = p;
    setPosState(p);
  };
  const setSize = (s: Size | null) => {
    sizeRef.current = s;
    setSizeState(s);
  };

  // Màn hình đổi kích thước (hoặc mở lại khung): kéo vị trí đã lưu về trong màn hình
  useEffect(() => {
    if (!active) return;
    const fit = () => {
      setWide(window.innerWidth >= WIDE);
      const el = ref.current;
      const p = posRef.current;
      if (!el || !p) return;
      const next = clampPos(p, el);
      if (next.left !== p.left || next.top !== p.top) setPos(next);
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [active, ref]);

  // ===== Kéo khung =====
  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    const el = ref.current;
    const target = e.target as Element;
    if (window.innerWidth < WIDE) return;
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
    setPos(clampPos({ left: e.clientX - d.dx, top: e.clientY - d.dy }, el));
  };

  const end = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    drag.current = null;
    const el = ref.current;
    if (!d || !el) return;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    if (!d.moved) return;
    save(POS_KEY, posRef.current);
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
    setSize(null);
    save(POS_KEY, null);
    save(SIZE_KEY, null);
  };

  // ===== Đổi cỡ: kéo góc trên bên trái, góc dưới bên phải của khung giữ nguyên chỗ =====
  const onResizeDown = (e: ReactPointerEvent<HTMLElement>) => {
    const el = ref.current;
    if (!el) return;
    e.preventDefault();
    e.stopPropagation();
    const r = el.getBoundingClientRect();
    resize.current = { right: r.right, bottom: r.bottom };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onResizeMove = (e: ReactPointerEvent<HTMLElement>) => {
    const d = resize.current;
    if (!d) return;
    const maxW = Math.max(MIN_W, d.right - EDGE);
    const maxH = Math.max(MIN_H, d.bottom - EDGE);
    const w = Math.min(Math.max(d.right - e.clientX, MIN_W), maxW);
    const h = Math.min(Math.max(d.bottom - e.clientY, MIN_H), maxH);
    setSize({ w, h });
    // Khung đã được kéo đi chỗ khác thì giữ góc dưới bên phải bằng cách dời góc trên bên trái
    if (posRef.current) setPos({ left: d.right - w, top: d.bottom - h });
  };

  const onResizeEnd = (e: ReactPointerEvent<HTMLElement>) => {
    if (!resize.current) return;
    resize.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    save(SIZE_KEY, sizeRef.current);
    save(POS_KEY, posRef.current);
  };

  const style: CSSProperties | undefined =
    wide && (pos || size)
      ? {
          ...(pos ? { left: pos.left, top: pos.top, right: 'auto', bottom: 'auto' } : {}),
          ...(size
            ? { width: size.w, height: size.h, maxWidth: `calc(100vw - ${EDGE * 2}px)`, maxHeight: `calc(100dvh - ${EDGE * 2}px)` }
            : {}),
        }
      : undefined;

  return {
    style,
    wide,
    handlers: { onPointerDown, onPointerMove, onPointerUp: end, onPointerCancel: end, onDoubleClick },
    resizeHandlers: { onPointerDown: onResizeDown, onPointerMove: onResizeMove, onPointerUp: onResizeEnd, onPointerCancel: onResizeEnd },
  };
}
