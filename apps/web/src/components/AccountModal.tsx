import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { ApiError, isAbortError } from '../api/http';
import { createAccount, listAccountRoles } from '../api/employees';
import type { AccountRole, CreatedAccount, Employee } from '../api/employees';
import './EmployeeFormModal.css';

type Props = {
  employee: Employee;
  onClose: () => void;
  onCreated: () => void; // báo trang danh sách tải lại
};

// Đổi câu báo lỗi của Backend sang tiếng Việt có dấu
const serverTexts: Record<string, string> = {
  'Nhan vien da co tai khoan': 'Nhân viên này đã có tài khoản.',
  'Nhan vien da nghi viec, khong the cap tai khoan': 'Nhân viên đã nghỉ việc, không thể cấp tài khoản.',
  'Khong the cap quyen vuot qua quyen cua ban': 'Bạn không thể cấp vai trò có quyền vượt quá quyền của bạn.',
  'Tai khoan nay dang bi khoa': 'Tài khoản dùng email này đang bị khóa.',
  'Email nay da dang ky nhung chua xac minh':
    'Email này đã được đăng ký trên TryTask nhưng chưa xác minh. Hãy nhờ người đó xác minh email rồi thử lại.',
  'Tai khoan nay da co ho so khac trong to chuc': 'Tài khoản này đã gắn với một hồ sơ khác trong tổ chức.',
};

export default function AccountModal({ employee, onClose, onCreated }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [roles, setRoles] = useState<AccountRole[] | null>(null);
  const [roleId, setRoleId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedAccount | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  // Danh sách vai trò mà người này được phép cấp
  useEffect(() => {
    const controller = new AbortController();
    listAccountRoles(controller.signal)
      .then((list) => {
        setRoles(list);
        // Mặc định chọn vai trò "Nhân viên" nếu có
        setRoleId((list.find((r) => r.name === 'Nhân viên') ?? list[0])?.id ?? '');
      })
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setRoles([]);
        setError('Không tải được danh sách vai trò.');
      });
    return () => controller.abort();
  }, []);

  const closeDialog = () => dialogRef.current?.close();

  const handleCreate = async () => {
    if (!roleId) return;
    setError(null);
    setSaving(true);
    try {
      const result = await createAccount(employee.id, roleId);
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
    if (!created?.temporaryPassword) return;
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
          <h2 id="account-title">
            {created ? (created.linkedExisting ? 'Đã liên kết tài khoản' : 'Đã cấp tài khoản') : 'Cấp tài khoản đăng nhập'}
          </h2>
          <button type="button" className="icon-btn" aria-label="Đóng" onClick={closeDialog}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {created ? (
            created.linkedExisting ? (
              <>
                <p>
                  Email <strong>{created.email}</strong> đã có tài khoản TryTask. Hệ thống đã liên kết tài khoản đó
                  với hồ sơ của <strong>{employee.fullName}</strong> và thêm vào tổ chức với vai trò{' '}
                  <strong>{created.roleName}</strong>.
                </p>
                <p className="field-hint">
                  Người này đăng nhập bằng mật khẩu hiện có của mình, rồi chọn tổ chức ở góc trên bên trái để làm
                  việc.
                </p>
              </>
            ) : (
              <>
                <p>
                  Tài khoản của <strong>{employee.fullName}</strong> đã được tạo với vai trò{' '}
                  <strong>{created.roleName}</strong>.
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
                  Mật khẩu chỉ hiển thị một lần. Hãy sao chép và gửi riêng cho nhân viên qua kênh an toàn, không gửi
                  công khai.
                </p>
              </>
            )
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
                  value={roleId}
                  onChange={(e) => setRoleId(e.target.value)}
                  disabled={saving || roles === null}
                >
                  {(roles ?? []).map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>

              <p className="field-hint">
                Nếu email này đã có tài khoản TryTask, hệ thống sẽ liên kết tài khoản đó vào tổ chức. Nếu chưa có, hệ
                thống tự tạo mật khẩu tạm.
              </p>
            </>
          )}
        </div>

        <div className="modal-footer">
          {created ? (
            <>
              {!created.linkedExisting && (
                <button type="button" className="btn-outline" onClick={handleCopy}>
                  {copied ? 'Đã sao chép' : 'Sao chép mật khẩu'}
                </button>
              )}
              <button type="button" className="btn-primary" onClick={closeDialog}>
                Xong
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn-outline" onClick={closeDialog} disabled={saving}>
                Hủy
              </button>
              <button type="button" className="btn-primary" onClick={handleCreate} disabled={saving || !roleId}>
                {saving ? 'Đang xử lý...' : 'Cấp tài khoản'}
              </button>
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}
