import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import { createPosition, updatePosition } from '../api/organization';
import type { PositionOption } from '../api/lookups';
import { orgErrorText } from '../utils/orgErrors';
import './EmployeeFormModal.css';

type Props = {
  position: PositionOption | null; // null = thêm mới, có giá trị = sửa
  onClose: () => void;
  onSaved: (message: string) => void;
};

export default function PositionFormModal({ position, onClose, onSaved }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState(position?.title ?? '');
  const [description, setDescription] = useState(position?.description ?? '');
  const [titleError, setTitleError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const isEdit = position !== null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const closeDialog = () => dialogRef.current?.close();

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    const trimmed = title.trim();
    if (trimmed === '') {
      setTitleError('Vui lòng nhập tên chức vụ.');
      return;
    }
    if (trimmed.length > 100) {
      setTitleError('Tên chức vụ tối đa 100 ký tự.');
      return;
    }

    setSaving(true);
    try {
      const input = {
        title: trimmed,
        description: description.trim() === '' ? null : description.trim(),
      };
      if (position) {
        await updatePosition(position.id, input);
        onSaved('Đã cập nhật chức vụ.');
      } else {
        await createPosition(input);
        onSaved('Đã thêm chức vụ mới.');
      }
    } catch (err) {
      setError(orgErrorText(err));
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="modal modal--small"
      aria-labelledby="position-form-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) closeDialog();
      }}
    >
      <form className="modal-card" onSubmit={handleSubmit} noValidate>
        <div className="modal-header">
          <h2 id="position-form-title">{isEdit ? 'Sửa chức vụ' : 'Thêm chức vụ'}</h2>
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
            <label htmlFor="pos-title">
              Tên chức vụ <span className="req">*</span>
            </label>
            <input
              id="pos-title"
              className="input"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setTitleError(null);
              }}
              aria-invalid={titleError ? true : undefined}
              disabled={saving}
            />
            {titleError && (
              <div className="field-error" role="alert">
                {titleError}
              </div>
            )}
          </div>

          <div className="field">
            <label htmlFor="pos-desc">Mô tả</label>
            <textarea
              id="pos-desc"
              value={description}
              maxLength={500}
              onChange={(e) => setDescription(e.target.value)}
              disabled={saving}
            />
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-outline" onClick={closeDialog} disabled={saving}>
            Hủy
          </button>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Đang lưu...' : 'Lưu'}
          </button>
        </div>
      </form>
    </dialog>
  );
}