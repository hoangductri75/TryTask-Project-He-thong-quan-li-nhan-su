import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import { createOrg } from '../api/orgs';
import { orgErrorText } from '../utils/orgErrors';
import './EmployeeFormModal.css';

type Props = {
  onClose: () => void;
  onCreated: (orgId: string) => void;
};

export default function CreateOrgModal({ onClose, onCreated }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState('');
  const [ownerName, setOwnerName] = useState('');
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

    if (name.trim().length < 2) {
      setError('Tên tổ chức cần ít nhất 2 ký tự.');
      return;
    }

    setSaving(true);
    try {
      const { org } = await createOrg(name.trim(), ownerName.trim() || undefined);
      onCreated(org.id);
    } catch (err) {
      setError(orgErrorText(err));
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="modal modal--small"
      aria-labelledby="create-org-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) closeDialog();
      }}
    >
      <form className="modal-card" onSubmit={handleSubmit} noValidate>
        <div className="modal-header">
          <h2 id="create-org-title">Tạo tổ chức mới</h2>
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
            <label htmlFor="org-name">Tên tổ chức (công ty)</label>
            <input
              id="org-name"
              className="input"
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={saving}
            />
            <div className="field-hint">
              Bạn sẽ là Chủ sở hữu. Hệ thống tạo sẵn các vai trò mẫu để bạn sửa theo ý.
            </div>
          </div>

          <div className="field">
            <label htmlFor="owner-name">Họ tên của bạn</label>
            <input
              id="owner-name"
              className="input"
              maxLength={100}
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              disabled={saving}
            />
            <div className="field-hint">
              Dùng làm tên hồ sơ nhân viên của bạn trong tổ chức này (để trống sẽ lấy theo email).
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-outline" onClick={closeDialog} disabled={saving}>
            Hủy
          </button>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Đang tạo...' : 'Tạo tổ chức'}
          </button>
        </div>
      </form>
    </dialog>
  );
}