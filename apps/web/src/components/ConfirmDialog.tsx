import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import './ConfirmDialog.css';

type Props = {
  title: string;
  children: ReactNode; // nội dung giải thích
  confirmText?: string;
  danger?: boolean; // nút xác nhận màu đỏ
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

// Hộp xác nhận nằm giữa màn hình (thay cho window.confirm của trình duyệt, vốn hiện ở mép trên)
export default function ConfirmDialog({ title, children, confirmText = 'Đồng ý', danger = false, busy = false, onConfirm, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      className="modal modal--small confirm-dialog"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault(); // nhấn Esc thì coi như hủy
        onCancel();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="confirm-body">
        <span className={danger ? 'confirm-icon confirm-icon--danger' : 'confirm-icon'}>
          <AlertTriangle size={22} />
        </span>
        <h2>{title}</h2>
        <div className="confirm-text">{children}</div>
      </div>
      <div className="confirm-actions">
        <button type="button" className="btn-outline" onClick={onCancel} disabled={busy}>
          Hủy
        </button>
        <button type="button" className={danger ? 'confirm-btn confirm-btn--danger' : 'confirm-btn'} onClick={onConfirm} disabled={busy}>
          {busy ? 'Đang xử lý...' : confirmText}
        </button>
      </div>
    </dialog>
  );
}
