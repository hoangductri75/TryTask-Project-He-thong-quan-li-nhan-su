import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react';

const WIDE = 900; // dưới chiều rộng này là điện thoại: vị trí và cỡ khung lưu riêng với máy tính
const MIN_W = 260;
const MIN_H = 300;
const EDGE = 8;

type Pos = { left: number; top: number };
type Size = { w: number; h: number };

const keyOf = (name: 'pos' | 'size') => `trytask:chat-${name}${window.innerWidth < WIDE ? '-m' : ''}`;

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

// Khung chat nhỏ:
// - kéo bằng thanh tiêu đề (chuột hoặc ngón tay);
// - đổi cỡ bằng nút kéo ở góc trên bên trái (máy tính) hoặc chụm/giãn hai ngón tay (điện thoại);
// - nhấp đúp thanh tiêu đề để trả về vị trí và cỡ ban đầu.
export function useDraggablePanel(ref: RefObject<HTMLElement | null>, active: boolean) {
  const [pos, setPosState] = useState<Pos | null>(() => load<Pos>(keyOf('pos'), (v) => num(v.left) && num(v.top)));
  const [size, setSizeState] = useState<Size | null>(() => load<Size>(keyOf('size'), (v) => num(v.w) && num(v.h)));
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

  // Đặt cỡ mới nhưng giữ nguyên góc dưới bên phải của khung
  const applySize = (w: number, h: number, right: number, bottom: number) => {
    const nw = Math.min(Math.max(w, MIN_W), Math.max(MIN_W, right - EDGE));
    const nh = Math.min(Math.max(h, MIN_H), Math.max(MIN_H, bottom - EDGE));
    setSize({ w: nw, h: nh });
    if (posRef.current) setPos({ left: right - nw, top: bottom - nh });
  };

  // Màn hình đổi kích thước (hoặc mở lại khung): kéo vị trí đã lưu về trong màn hình
  useEffect(() => {
    if (!active) return;
    const fit = () => {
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

  // Điện thoại: chụm hai ngón tay để thu nhỏ, giãn ra để phóng to
  useEffect(() => {
    const el = ref.current;
    if (!active || !el) return;
    let st: { d0: number; w0: number; h0: number; right: number; bottom: number } | null = null;
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      drag.current = null;
      const r = el.getBoundingClientRect();
      // Trên điện thoại khung được đặt bằng CSS: đổi sang tọa độ cụ thể để đổi cỡ theo góc dưới bên phải
      if (!posRef.current && window.innerWidth < WIDE) setPos({ left: r.left, top: r.top });
      st = { d0: Math.max(1, dist(e.touches)), w0: r.width, h0: r.height, right: r.right, bottom: r.bottom };
    };
    const onMove = (e: TouchEvent) => {
      if (!st || e.touches.length !== 2) return;
      e.preventDefault();
      const k = dist(e.touches) / st.d0;
      applySize(st.w0 * k, st.h0 * k, st.right, st.bottom);
    };
    const onEnd = (e: TouchEvent) => {
      if (!st || e.touches.length >= 2) return;
      st = null;
      save(keyOf('size'), sizeRef.current);
      save(keyOf('pos'), posRef.current);
    };

    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
    // applySize chỉ dùng ref và setState nên không cần theo dõi
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, ref]);

  // ===== Kéo khung =====
  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    const el = ref.current;
    const target = e.target as Element;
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
    save(keyOf('pos'), posRef.current);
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
    save(keyOf('pos'), null);
    save(keyOf('size'), null);
  };

  // ===== Nút kéo đổi cỡ ở góc trên bên trái: góc dưới bên phải của khung giữ nguyên chỗ =====
  const onResizeDown = (e: ReactPointerEvent<HTMLElement>) => {
    const el = ref.current;
    if (!el) return;
    e.preventDefault();
    e.stopPropagation();
    const r = el.getBoundingClientRect();
    if (!posRef.current && window.innerWidth < WIDE) setPos({ left: r.left, top: r.top });
    resize.current = { right: r.right, bottom: r.bottom };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onResizeMove = (e: ReactPointerEvent<HTMLElement>) => {
    const d = resize.current;
    if (!d) return;
    applySize(d.right - e.clientX, d.bottom - e.clientY, d.right, d.bottom);
  };

  const onResizeEnd = (e: ReactPointerEvent<HTMLElement>) => {
    if (!resize.current) return;
    resize.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    save(keyOf('size'), sizeRef.current);
    save(keyOf('pos'), posRef.current);
  };

  const style: CSSProperties | undefined =
    pos || size
      ? {
          ...(pos ? { left: pos.left, top: pos.top, right: 'auto', bottom: 'auto' } : {}),
          ...(size
            ? { width: size.w, height: size.h, maxWidth: `calc(100vw - ${EDGE * 2}px)`, maxHeight: `calc(100dvh - ${EDGE * 2}px)` }
            : {}),
        }
      : undefined;

  return {
    style,
    handlers: { onPointerDown, onPointerMove, onPointerUp: end, onPointerCancel: end, onDoubleClick },
    resizeHandlers: { onPointerDown: onResizeDown, onPointerMove: onResizeMove, onPointerUp: onResizeEnd, onPointerCancel: onResizeEnd },
  };
}
