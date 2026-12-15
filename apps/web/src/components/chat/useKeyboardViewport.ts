import { useEffect } from 'react';

// Điện thoại: khi bàn phím hiện, trình duyệt (nhất là iOS Safari) không co khung nhìn mà đẩy cả trang lên,
// khiến ô nhập tin nhắn bị lệch. Hook này đo phần màn hình còn nhìn thấy để khung chat bám đúng vào đó.
export function useKeyboardViewport(active: boolean) {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!active || !vv) return;
    const root = document.documentElement;

    const update = () => {
      const narrow = window.innerWidth < 900;
      if (!narrow) {
        root.classList.remove('kb-open');
        return;
      }
      root.style.setProperty('--vv-h', `${vv.height}px`);
      root.style.setProperty('--vv-top', `${vv.offsetTop}px`);
      const keyboard = window.innerHeight - vv.height > 120;
      root.classList.toggle('kb-open', keyboard);
    };

    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      root.classList.remove('kb-open');
      root.style.removeProperty('--vv-h');
      root.style.removeProperty('--vv-top');
    };
  }, [active]);
}
