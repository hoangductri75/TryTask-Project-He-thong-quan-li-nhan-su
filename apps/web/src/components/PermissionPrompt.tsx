import { useEffect, useState } from 'react';
import { Camera, MapPin, Mic } from 'lucide-react';
import './PermissionPrompt.css';

const KEY = 'trytask:permissions-asked';

// Hộp xin quyền camera, micro và vị trí khi vào phần mềm (hỏi một lần cho mỗi thiết bị).
// Trình duyệt chỉ cho xin quyền sau khi người dùng bấm nút, nên cần hộp này.
export default function PermissionPrompt() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    try {
      if (!localStorage.getItem(KEY)) setOpen(true);
    } catch {
      /* bỏ qua */
    }
  }, []);

  const close = () => {
    try {
      localStorage.setItem(KEY, '1');
    } catch {
      /* bỏ qua */
    }
    setOpen(false);
  };

  const allow = async () => {
    setBusy(true);
    setNote(null);
    const denied: string[] = [];
    if (navigator.mediaDevices?.getUserMedia) {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        s.getTracks().forEach((t) => t.stop());
      } catch {
        denied.push('camera/micro');
      }
    }
    if (navigator.geolocation) {
      await new Promise<void>((resolve) => {
        navigator.geolocation.getCurrentPosition(
          () => resolve(),
          () => {
            denied.push('vị trí');
            resolve();
          },
          { timeout: 10000 },
        );
      });
    }
    setBusy(false);
    if (denied.length > 0) {
      setNote(`Chưa được phép: ${denied.join(', ')}. Bạn có thể bật lại trong cài đặt của trình duyệt (biểu tượng ổ khóa cạnh địa chỉ trang).`);
      try {
        localStorage.setItem(KEY, '1');
      } catch {
        /* bỏ qua */
      }
      return;
    }
    close();
  };

  if (!open) return null;

  return (
    <div className="perm-backdrop" role="dialog" aria-modal="true" aria-label="Cho phép truy cập thiết bị">
      <div className="perm-card">
        <h2>Cho phép truy cập thiết bị</h2>
        <ul>
          <li><Camera size={18} /> Camera: chụp ảnh khi chấm công</li>
          <li><Mic size={18} /> Micro: ghi âm tin nhắn thoại</li>
          <li><MapPin size={18} /> Vị trí: xác nhận bạn đang ở văn phòng</li>
        </ul>
        {note && <div className="alert-error">{note}</div>}
        <div className="perm-actions">
          {note ? (
            <button className="btn-primary btn-primary--inline" onClick={close}>Đóng</button>
          ) : (
            <>
              <button className="btn-outline" onClick={close} disabled={busy}>Để sau</button>
              <button className="btn-primary btn-primary--inline" onClick={() => void allow()} disabled={busy}>
                {busy ? 'Đang xin quyền...' : 'Cho phép'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
