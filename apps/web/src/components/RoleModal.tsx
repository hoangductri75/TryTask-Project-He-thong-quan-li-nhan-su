import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import { createRole, updateRole } from '../api/orgs';
import type { OrgRoleItem, PermissionInfo } from '../api/orgs';
import { orgErrorText } from '../utils/orgErrors';
import './EmployeeFormModal.css';
import './RoleModal.css';

type Props = {
  orgId: string;
  role: OrgRoleItem | null; // null = tạo mới
  catalog: PermissionInfo[]; // danh mục quyền
  myPermissions: string[]; // quyền của chính mình (chỉ được cấp những quyền mình có)
  onClose: () => void;
  onSaved: (message: string) => void;
};

export default function RoleModal({ orgId, role, catalog, myPermissions, onClose, onSaved }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(role?.name ?? '');
  const [description, setDescription] = useState(role?.description ?? '');
  const [selected, setSelected] = useState<Set<string>>(new Set(role?.permissions ?? []));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const closeDialog = () => dialogRef.current?.close();

  const toggle = (key: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  // Gom quyền theo nhóm, giữ thứ tự xuất hiện
  const groups: { name: string; items: PermissionInfo[] }[] = [];
  for (const p of catalog) {
    const group = groups.find((g) => g.name === p.group);
    if (group) group.items.push(p);
    else groups.push({ name: p.group, items: [p] });
  }

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (name.trim().length < 2) {
      setError('Tên vai trò cần ít nhất 2 ký tự.');
      return;
    }

    const input = {
      name: name.trim(),
      description: description.trim() === '' ? undefined : description.trim(),
      permissions: [...selected],
    };

    setSaving(true);
    try {
      if (role) {
        await updateRole(orgId, role.id, input);
        onSaved('Đã lưu vai trò.');
      } else {
        await createRole(orgId, input);
        onSaved('Đã tạo vai trò.');
      }
    } catch (err) {
      setError(orgErrorText(err));
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="modal role-modal"
      aria-labelledby="role-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) closeDialog();
      }}
    >
      <form className="modal-card" onSubmit={handleSubmit} noValidate>
        <div className="modal-header">
          <h2 id="role-title">{role ? `Sửa vai trò: ${role.name}` : 'Tạo vai trò mới'}</h2>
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
            <label htmlFor="role-name">Tên vai trò</label>
            <input
              id="role-name"
              className="input"
              maxLength={50}
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={saving}
            />
          </div>

          <div className="field">
            <label htmlFor="role-desc">Mô tả (không bắt buộc)</label>
            <input
              id="role-desc"
              className="input"
              maxLength={200}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={saving}
            />
          </div>

          <p className="field-hint">
            Bạn chỉ có thể cấp những quyền mà chính bạn có. Quyền bị khóa (chữ xám) là quyền bạn không có.
          </p>

          {groups.map((group) => (
            <div className="perm-group" key={group.name}>
              <h3>{group.name}</h3>
              {group.items.map((p) => {
                const locked = !myPermissions.includes(p.key);
                return (
                  <label
                    key={p.key}
                    className={`perm-item ${locked ? 'perm-item--locked' : ''}`}
                  >
                    <input
                      type="checkbox"
                      checked={selected.has(p.key)}
                      onChange={() => toggle(p.key)}
                      disabled={saving || locked}
                    />
                    {p.label}
                  </label>
                );
              })}
            </div>
          ))}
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