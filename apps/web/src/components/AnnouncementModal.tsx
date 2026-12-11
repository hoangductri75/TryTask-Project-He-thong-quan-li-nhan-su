import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import { createAnnouncement } from '../api/announcements';
import { teamErrorText } from '../utils/teamErrors';
import './EmployeeFormModal.css';
import './AnnouncementModal.css';

type Props = {
  orgId: string;
  orgName: string;
  onClose: () => void;
  onSent: (message: string) => void;
};

export default function AnnouncementModal({ orgId, orgName, onClose, onSent }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const closeDialog = () => dialogRef.current?.close();

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (title.trim().length < 2) {
      setError('Tiêu đề cần ít nhất 2 ký tự.');
      return;
    }
    if (body.trim().length < 1) {
      setError('Hãy nhập nội dung thông báo.');
      return;
    }

    setSaving(true);
    try {
      const result = await createAnnouncement(orgId, { title: title.trim(), body: body.trim() });
      onSent(`Đã gửi thông báo tới ${result.notified} thành viên.`);
    } catch (err) {
      setError(teamErrorText(err));
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="modal"
      aria-labelledby="announce-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) closeDialog();
      }}
    >
      <form className="modal-card" onSubmit={handleSubmit} noValidate>
        <div className="modal-header">
          <h2 id="announce-title">Gửi thông báo tới toàn bộ {orgName}</h2>
          <button type="button" className="icon-btn" aria-label="Đóng" onClick={closeDialog}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {error && (
            <div className="alert-error" role="alert">
              {error}
            </div>
          )}

          <div className="field">
            <label htmlFor="announce-heading">Tiêu đề</label>
            <input
              id="announce-heading"
              className="input"
              maxLength={150}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={saving}
            />
          </div>

          <div className="field">
            <label htmlFor="announce-content">Nội dung</label>
            <textarea
              id="announce-content"
              className="announce-textarea"
              maxLength={2000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              disabled={saving}
            />
            <div className="field-hint">{body.length}/2000 ký tự. Mọi thành viên sẽ nhận thông báo trên chuông.</div>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-outline" onClick={closeDialog} disabled={saving}>
            Hủy
          </button>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Đang gửi...' : 'Gửi thông báo'}
          </button>
        </div>
      </form>
    </dialog>
  );
}