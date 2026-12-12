import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { ApiError } from '../api/http';
import { createAccount } from '../api/employees';
import type { CreatedAccount, Employee } from '../api/employees';
import type { Role } from '../api/auth';
import { useOrg } from '../org/useOrg';
import { roleLabels } from '../config/navigation';
import './EmployeeFormModal.css';

type Props = {
  employee: Employee;
  onClose: () => void;
  onCreated: () => void; // báo trang danh sách tải lại
};

// Đổi câu báo lỗi của Backend sang tiếng Việt có dấu
const serverTexts: Record<string, string> = {
  'Nhan vien da co tai khoan': 'Nhân viên này đã có tài khoản.',
  'Email nay da co tai khoan': 'Email này đã có tài khoản khác sử dụng.',
  'Nhan vien da nghi viec, khong the cap tai khoan': 'Nhân viên đã nghỉ việc, không thể cấp tài khoản.',
  'Ban chi duoc cap vai tro Nhan vien hoac Quan ly': 'Bạn chỉ được cấp vai trò Nhân viên hoặc Quản lý.',
};

export default function AccountModal({ employee, onClose, onCreated }: Props) {
  const { current: currentOrg } = useOrg();
  const dialogRef = useRef<HTMLDialogElement>(null);

  // ADMIN cấp được mọi vai trò; HR chỉ cấp Nhân viên hoặc Quản lý
  const allowedRoles: Role[] =
    currentOrg?.isOwner ? ['EMPLOYEE', 'MANAGER', 'HR', 'ADMIN'] : ['EMPLOYEE', 'MANAGER'];

  const [role, setRole] = useState<Role>('EMPLOYEE');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedAccount | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const closeDialog = () => dialogRef.current?.close();

  const handleCreate = async () => {
    setError(null);
    setSaving(true);
    try {
      const result = await createAccount(employee.id, role);
      setCreated(result);
      onCreated();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(serverTexts[err.serverMessage ?? ''] ?? err.message);
      } else {
        setError('Đã xảy ra lỗi không xác định.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.temporaryPassword);
      setCopied(true);
    } catch {
      // Không sao chép được thì người dùng tự bôi đen và sao chép
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="modal modal--small"
      aria-labelledby="account-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) closeDialog();
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <h2 id="account-title">{created ? 'Đã cấp tài khoản' : 'Cấp tài khoản đăng nhập'}</h2>
          <button type="button" className="icon-btn" aria-label="Đóng" onClick={closeDialog}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {created ? (
            <>
              <p>
                Tài khoản của <strong>{employee.fullName}</strong> đã được tạo với vai trò{' '}
                <strong>{roleLabels[created.role]}</strong>.
              </p>

              <div className="secret-box">
                <div className="secret-label">Email đăng nhập</div>
                <div className="secret-value">{created.email}</div>
              </div>

              <div className="secret-box">
                <div className="secret-label">Mật khẩu tạm</div>
                <div className="secret-value">{created.temporaryPassword}</div>
              </div>

              <p className="warning-text">
                Mật khẩu chỉ hiển thị một lần. Hãy sao chép và gửi riêng cho nhân viên qua kênh an
                toàn, không gửi công khai.
              </p>
            </>
          ) : (
            <>
              {error && (
                <div className="alert-error" role="alert">
                  {error}
                </div>
              )}

              <p>
                Nhân viên: <strong>{employee.fullName}</strong>
                <br />
                Email đăng nhập: <strong>{employee.email}</strong>
              </p>

              <div className="field">
                <label htmlFor="account-role">Vai trò</label>
                <select
                  id="account-role"
                  className="select"
                  value={role}
                  onChange={(e) => setRole(e.target.value as Role)}
                  disabled={saving}
                >
                  {allowedRoles.map((r) => (
                    <option key={r} value={r}>
                      {roleLabels[r]}
                    </option>
                  ))}
                </select>
              </div>

              <p className="field-hint">Hệ thống sẽ tự tạo một mật khẩu tạm cho tài khoản này.</p>
            </>
          )}
        </div>

        <div className="modal-footer">
          {created ? (
            <>
              <button type="button" className="btn-outline" onClick={handleCopy}>
                {copied ? 'Đã sao chép' : 'Sao chép mật khẩu'}
              </button>
              <button type="button" className="btn-primary" onClick={closeDialog}>
                Xong
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn-outline" onClick={closeDialog} disabled={saving}>
                Hủy
              </button>
              <button type="button" className="btn-primary" onClick={handleCreate} disabled={saving}>
                {saving ? 'Đang tạo...' : 'Cấp tài khoản'}
              </button>
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}