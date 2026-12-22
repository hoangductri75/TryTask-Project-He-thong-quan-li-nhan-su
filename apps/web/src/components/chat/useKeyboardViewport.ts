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
      // Chỗ bàn phím che: tính từ đáy khung nhìn thật đến đáy phần còn nhìn thấy.
      // Khung chat bám đáy vào đúng chỗ này nên ô nhập luôn nằm sát bàn phím.
      const covered = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      root.style.setProperty('--vv-h', `${vv.height}px`);
      root.style.setProperty('--vv-top', `${vv.offsetTop}px`);
      root.style.setProperty('--kb-bottom', `${covered}px`);
      const open = window.innerHeight - vv.height > 120 || covered > 120;
      root.classList.toggle('kb-open', open);
      // Trang Tin nhắn: giữ trang gốc ở đầu, để iOS chỉ dịch phần nhìn thấy chứ không trượt cả trang
      if (open && window.scrollY !== 0 && document.querySelector('.chat-page')) window.scrollTo(0, 0);
    };

    // iOS đôi khi báo kích thước muộn hoặc thiếu khi bàn phím mở hay đóng: đo lại sau khi nó ổn định
    const settle = () => {
      update();
      window.setTimeout(update, 120);
      window.setTimeout(update, 400);
    };

    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    document.addEventListener('focusin', settle);
    document.addEventListener('focusout', settle);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      document.removeEventListener('focusin', settle);
      document.removeEventListener('focusout', settle);
      root.classList.remove('kb-open');
      root.style.removeProperty('--vv-h');
      root.style.removeProperty('--vv-top');
      root.style.removeProperty('--kb-bottom');
    };
  }, [active]);
}
