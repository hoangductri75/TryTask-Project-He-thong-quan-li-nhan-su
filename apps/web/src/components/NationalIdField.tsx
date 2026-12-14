import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { ApiError } from '../api/http';
import { revealNationalId } from '../api/profile';
import './NationalIdField.css';

type Props = { employeeId: string; masked: string | null | undefined };

// Hiển thị CCCD đã che; bấm biểu tượng con mắt để xem đầy đủ (nếu có quyền)
export default function NationalIdField({ employeeId, masked }: Props) {
  const [full, setFull] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  if (!masked) return <span>—</span>;

  const toggle = async () => {
    if (shown) {
      setShown(false);
      return;
    }
    setNote(null);
    if (full) {
      setShown(true);
      return;
    }
    setBusy(true);
    try {
      const value = await revealNationalId(employeeId);
      setFull(value);
      setShown(true);
    } catch (err) {
      setNote(err instanceof ApiError && err.status === 403 ? 'Bạn không có quyền xem đầy đủ.' : 'Không tải được số CCCD.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="nid">
      <span className="nid-value">{shown && full ? full : masked}</span>
      <button type="button" className="nid-btn" onClick={() => void toggle()} disabled={busy} aria-label={shown ? 'Ẩn số CCCD' : 'Hiện số CCCD'}>
        {shown ? <EyeOff size={15} /> : <Eye size={15} />}
      </button>
      {note && <span className="nid-note">{note}</span>}
    </span>
  );
}
