import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import { createDepartment, updateDepartment } from '../api/organization';
import type { DepartmentOption } from '../api/lookups';
import { orgErrorText } from '../utils/orgErrors';
import './EmployeeFormModal.css';

type Props = {
  department: DepartmentOption | null; // null = thêm mới, có giá trị = sửa
  departments: DepartmentOption[];
  onClose: () => void;
  onSaved: (message: string) => void;
};

// Id của một phòng ban và mọi phòng ban con, cháu của nó
function descendantIds(rootId: string, all: DepartmentOption[]): Set<string> {
  const ids = new Set<string>([rootId]);
  let added = true;
  while (added) {
    added = false;
    for (const d of all) {
      if (d.parentId && ids.has(d.parentId) && !ids.has(d.id)) {
        ids.add(d.id);
        added = true;
      }
    }
  }
  return ids;
}

export default function DepartmentFormModal({ department, departments, onClose, onSaved }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(department?.name ?? '');
  const [description, setDescription] = useState(department?.description ?? '');
  const [parentId, setParentId] = useState(department?.parentId ?? '');
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const isEdit = department !== null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const closeDialog = () => dialogRef.current?.close();

  // Khi sửa: không cho chọn chính nó hoặc phòng ban con làm phòng ban cha (tránh vòng lặp)
  const excluded = department ? descendantIds(department.id, departments) : new Set<string>();
  const parentOptions = departments.filter((d) => !excluded.has(d.id));

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    const trimmed = name.trim();
    if (trimmed === '') {
      setNameError('Vui lòng nhập tên phòng ban.');
      return;
    }
    if (trimmed.length > 100) {
      setNameError('Tên phòng ban tối đa 100 ký tự.');
      return;
    }

    setSaving(true);
    try {
      const input = {
        name: trimmed,
        description: description.trim() === '' ? null : description.trim(),
        parentId: parentId === '' ? null : parentId,
      };
      if (department) {
        await updateDepartment(department.id, input);
        onSaved('Đã cập nhật phòng ban.');
      } else {
        await createDepartment(input);
        onSaved('Đã thêm phòng ban mới.');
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
      aria-labelledby="department-form-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) closeDialog();
      }}
    >
      <form className="modal-card" onSubmit={handleSubmit} noValidate>
        <div className="modal-header">
          <h2 id="department-form-title">{isEdit ? 'Sửa phòng ban' : 'Thêm phòng ban'}</h2>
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
            <label htmlFor="dept-name">
              Tên phòng ban <span className="req">*</span>
            </label>
            <input
              id="dept-name"
              className="input"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setNameError(null);
              }}
              aria-invalid={nameError ? true : undefined}
              disabled={saving}
            />
            {nameError && (
              <div className="field-error" role="alert">
                {nameError}
              </div>
            )}
          </div>

          <div className="field">
            <label htmlFor="dept-parent">Phòng ban cha</label>
            <select
              id="dept-parent"
              className="select"
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              disabled={saving}
            >
              <option value="">Không có (cấp cao nhất)</option>
              {parentOptions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="dept-desc">Mô tả</label>
            <textarea
              id="dept-desc"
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