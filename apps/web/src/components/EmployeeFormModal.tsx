import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { X } from 'lucide-react';
import { ApiError, isAbortError } from '../api/http';
import { createEmployee, listEmployees, updateEmployee } from '../api/employees';
import type { Employee, EmployeeInput, EmployeeStatus, Gender } from '../api/employees';
import type { DepartmentOption, PositionOption } from '../api/lookups';
import { statusLabels } from '../utils/format';
import './EmployeeFormModal.css';

type Props = {
  employee: Employee | null; // null = thêm mới, có giá trị = sửa
  departments: DepartmentOption[];
  positions: PositionOption[];
  onClose: () => void;
  onSaved: (message: string) => void;
};

// Giá trị các ô nhập luôn là chuỗi
type Values = {
  employeeCode: string;
  fullName: string;
  email: string;
  phone: string;
  address: string;
  dateOfBirth: string;
  gender: string;
  hireDate: string;
  status: EmployeeStatus;
  departmentId: string;
  positionId: string;
  managerId: string;
};

type Errors = Partial<Record<keyof Values, string>>;

type ManagerOption = { id: string; fullName: string; employeeCode: string };

function toValues(e: Employee | null): Values {
  return {
    employeeCode: e?.employeeCode ?? '',
    fullName: e?.fullName ?? '',
    email: e?.email ?? '',
    phone: e?.phone ?? '',
    address: e?.address ?? '',
    dateOfBirth: e?.dateOfBirth ?? '',
    gender: e?.gender ?? '',
    hireDate: e?.hireDate ?? '',
    status: e?.status ?? 'ACTIVE',
    departmentId: e?.department?.id ?? '',
    positionId: e?.position?.id ?? '',
    managerId: e?.manager?.id ?? '',
  };
}

// Ô để trống thì gửi null
function toPayload(v: Values): EmployeeInput {
  const orNull = (s: string) => (s.trim() === '' ? null : s.trim());
  return {
    employeeCode: v.employeeCode.trim(),
    fullName: v.fullName.trim(),
    email: v.email.trim(),
    phone: orNull(v.phone),
    address: orNull(v.address),
    dateOfBirth: v.dateOfBirth === '' ? null : v.dateOfBirth,
    gender: v.gender === '' ? null : (v.gender as Gender),
    hireDate: v.hireDate,
    status: v.status,
    departmentId: v.departmentId === '' ? null : v.departmentId,
    positionId: v.positionId === '' ? null : v.positionId,
    managerId: v.managerId === '' ? null : v.managerId,
  };
}

// Kiểm tra ngay trên giao diện để người dùng đỡ chờ. Backend vẫn kiểm tra lại lần nữa.
function validate(v: Values): Errors {
  const e: Errors = {};
  const today = new Date().toISOString().slice(0, 10);

  if (!/^[A-Za-z0-9-]{3,20}$/.test(v.employeeCode.trim())) {
    e.employeeCode = 'Mã gồm 3-20 ký tự chữ, số hoặc dấu gạch ngang.';
  }
  if (v.fullName.trim() === '') {
    e.fullName = 'Vui lòng nhập họ tên.';
  } else if (v.fullName.trim().length > 100) {
    e.fullName = 'Họ tên tối đa 100 ký tự.';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) {
    e.email = 'Email không hợp lệ.';
  }
  if (v.phone.trim() !== '' && !/^[0-9+()\-\s]{8,20}$/.test(v.phone.trim())) {
    e.phone = 'Số điện thoại không hợp lệ.';
  }
  if (v.hireDate === '') {
    e.hireDate = 'Vui lòng chọn ngày vào làm.';
  }
  if (v.dateOfBirth !== '' && v.dateOfBirth >= today) {
    e.dateOfBirth = 'Ngày sinh phải ở trong quá khứ.';
  }
  return e;
}

// Đổi thông báo lỗi của Backend sang câu tiếng Việt có dấu
const issueTexts: Record<string, string> = {
  'Ma nhan vien gom 3-20 ky tu chu, so hoac dau gach ngang':
    'Mã gồm 3-20 ký tự chữ, số hoặc dấu gạch ngang.',
  'So dien thoai khong hop le': 'Số điện thoại không hợp lệ.',
  'Ngay phai co dang YYYY-MM-DD': 'Ngày không hợp lệ.',
  'Ngay khong ton tai': 'Ngày không tồn tại.',
  'Ngay sinh phai o trong qua khu': 'Ngày sinh phải ở trong quá khứ.',
};

function issueText(message: string): string {
  return issueTexts[message] ?? 'Giá trị không hợp lệ.';
}

// Một ô nhập: nhãn + ô + thông báo lỗi
function Field(props: {
  id: string;
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  full?: boolean;
  children: ReactNode;
}) {
  const { id, label, required, error, hint, full, children } = props;
  return (
    <div className={`field ${full ? 'field--full' : ''}`}>
      <label htmlFor={id}>
        {label}
        {required && <span className="req"> *</span>}
      </label>
      {children}
      {hint && !error && <div className="field-hint">{hint}</div>}
      {error && (
        <div className="field-error" id={`${id}-error`} role="alert">
          {error}
        </div>
      )}
    </div>
  );
}

export default function EmployeeFormModal({
  employee,
  departments,
  positions,
  onClose,
  onSaved,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [values, setValues] = useState<Values>(() => toValues(employee));
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [managers, setManagers] = useState<ManagerOption[] | null>(null);
  const isEdit = employee !== null;

  // Mở hộp thoại ở chế độ "modal": trình duyệt tự khóa phần phía sau và xử lý phím Esc
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  // Nạp danh sách người có thể làm quản lý (nhân viên đang làm việc, tối đa 100 người)
  useEffect(() => {
    const controller = new AbortController();

    listEmployees({ status: 'ACTIVE', page: 1, pageSize: 100 }, controller.signal)
      .then((res) =>
        setManagers(
          res.items.map((e) => ({ id: e.id, fullName: e.fullName, employeeCode: e.employeeCode })),
        ),
      )
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setManagers([]); // lỗi thì để danh sách trống, các ô khác vẫn dùng được
      });

    return () => controller.abort();
  }, []);

  const closeDialog = () => dialogRef.current?.close();

  const setField = <K extends keyof Values>(key: K, value: Values[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: undefined })); // sửa ô nào thì xóa lỗi ô đó
  };

  // Danh sách chọn quản lý: bỏ chính người đang sửa, và giữ lại quản lý hiện tại dù người đó không còn "đang làm việc"
  const managerOptions: ManagerOption[] = (managers ?? []).filter((m) => m.id !== employee?.id);
  if (employee?.manager && !managerOptions.some((m) => m.id === employee.manager?.id)) {
    managerOptions.unshift({
      id: employee.manager.id,
      fullName: employee.manager.fullName,
      employeeCode: '',
    });
  }

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);

    const found = validate(values);
    if (Object.keys(found).length > 0) {
      setErrors(found);
      return;
    }

    setSaving(true);
    try {
      if (employee) {
        await updateEmployee(employee.id, toPayload(values));
        onSaved('Đã cập nhật hồ sơ nhân viên.');
      } else {
        await createEmployee(toPayload(values));
        onSaved('Đã thêm nhân viên mới.');
      }
    } catch (err) {
      if (err instanceof ApiError) {
        const next: Errors = {};
        for (const issue of err.issues) {
          if (issue.field in values) {
            next[issue.field as keyof Values] = issueText(issue.message);
          }
        }
        const msg = err.serverMessage ?? '';
        if (msg === 'Ma nhan vien da ton tai') next.employeeCode = 'Mã nhân viên đã tồn tại.';
        if (msg === 'Email da duoc su dung') next.email = 'Email đã được sử dụng.';
        if (msg === 'Nguoi quan ly khong ton tai') next.managerId = 'Người quản lý không tồn tại.';
        if (msg === 'Nhan vien khong the tu quan ly chinh minh') {
          next.managerId = 'Nhân viên không thể tự quản lý chính mình.';
        }
        if (msg.startsWith('Khong the chon cap duoi')) {
          next.managerId = 'Không thể chọn cấp dưới làm người quản lý (tạo vòng lặp).';
        }

        const limit = msg.startsWith('Da dat gioi han')
          ? 'Tổ chức đã đạt số nhân viên tối đa của gói. Hãy nâng cấp gói ở mục Gói và thanh toán để thêm nhân viên.'
          : null;
        setErrors(next);
        if (Object.keys(next).length === 0) setFormError(limit ?? err.message);
      } else {
        setFormError('Đã xảy ra lỗi không xác định.');
      }
      setSaving(false);
    }
  };

  const err = (key: keyof Values) => errors[key];
  const invalid = (key: keyof Values) => (errors[key] ? true : undefined);

  return (
    <dialog
      ref={dialogRef}
      className="modal"
      aria-labelledby="employee-form-title"
      onClose={onClose}
      onClick={(e) => {
        // Bấm ra ngoài hộp (vào lớp nền mờ) thì đóng
        if (e.target === e.currentTarget && !saving) closeDialog();
      }}
    >
      <form className="modal-card" onSubmit={handleSubmit} noValidate>
        <div className="modal-header">
          <h2 id="employee-form-title">{isEdit ? 'Sửa nhân viên' : 'Thêm nhân viên'}</h2>
          <button type="button" className="icon-btn" aria-label="Đóng" onClick={closeDialog}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {formError && (
            <div className="alert-error" role="alert">
              {formError}
            </div>
          )}

          <div className="form-grid">
            <Field id="employeeCode" label="Mã nhân viên" required error={err('employeeCode')}>
              <input
                id="employeeCode"
                className="input"
                value={values.employeeCode}
                onChange={(e) => setField('employeeCode', e.target.value)}
                aria-invalid={invalid('employeeCode')}
                disabled={saving}
              />
            </Field>

            <Field id="fullName" label="Họ và tên" required error={err('fullName')}>
              <input
                id="fullName"
                className="input"
                value={values.fullName}
                onChange={(e) => setField('fullName', e.target.value)}
                aria-invalid={invalid('fullName')}
                disabled={saving}
              />
            </Field>

            <Field id="email" label="Email" required error={err('email')}>
              <input
                id="email"
                className="input"
                type="email"
                value={values.email}
                onChange={(e) => setField('email', e.target.value)}
                aria-invalid={invalid('email')}
                disabled={saving}
              />
            </Field>

            <Field id="phone" label="Số điện thoại" error={err('phone')}>
              <input
                id="phone"
                className="input"
                type="tel"
                value={values.phone}
                onChange={(e) => setField('phone', e.target.value)}
                aria-invalid={invalid('phone')}
                disabled={saving}
              />
            </Field>

            <Field id="dateOfBirth" label="Ngày sinh" error={err('dateOfBirth')}>
              <input
                id="dateOfBirth"
                className="input"
                type="date"
                value={values.dateOfBirth}
                onChange={(e) => setField('dateOfBirth', e.target.value)}
                aria-invalid={invalid('dateOfBirth')}
                disabled={saving}
              />
            </Field>

            <Field id="gender" label="Giới tính" error={err('gender')}>
              <select
                id="gender"
                className="select"
                value={values.gender}
                onChange={(e) => setField('gender', e.target.value)}
                disabled={saving}
              >
                <option value="">Chưa cập nhật</option>
                <option value="MALE">Nam</option>
                <option value="FEMALE">Nữ</option>
                <option value="OTHER">Khác</option>
              </select>
            </Field>

            <Field id="departmentId" label="Phòng ban" error={err('departmentId')}>
              <select
                id="departmentId"
                className="select"
                value={values.departmentId}
                onChange={(e) => setField('departmentId', e.target.value)}
                disabled={saving}
              >
                <option value="">Chưa chọn</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </Field>

            <Field id="positionId" label="Chức vụ" error={err('positionId')}>
              <select
                id="positionId"
                className="select"
                value={values.positionId}
                onChange={(e) => setField('positionId', e.target.value)}
                disabled={saving}
              >
                <option value="">Chưa chọn</option>
                {positions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </Field>

            <Field id="hireDate" label="Ngày vào làm" required error={err('hireDate')}>
              <input
                id="hireDate"
                className="input"
                type="date"
                value={values.hireDate}
                onChange={(e) => setField('hireDate', e.target.value)}
                aria-invalid={invalid('hireDate')}
                disabled={saving}
              />
            </Field>

            <Field
              id="status"
              label="Trạng thái"
              error={err('status')}
              hint={
                isEdit && values.status === 'RESIGNED'
                  ? 'Chuyển sang "Đã nghỉ việc" sẽ gỡ nhân viên khỏi tổ chức này (nếu có tài khoản).'
                  : undefined
              }
            >
              <select
                id="status"
                className="select"
                value={values.status}
                onChange={(e) => setField('status', e.target.value as EmployeeStatus)}
                disabled={saving}
              >
                {(Object.keys(statusLabels) as EmployeeStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {statusLabels[s]}
                  </option>
                ))}
              </select>
            </Field>

            <Field
              id="managerId"
              label="Quản lý trực tiếp"
              full
              error={err('managerId')}
              hint={managers === null ? 'Đang tải danh sách nhân viên...' : undefined}
            >
              <select
                id="managerId"
                className="select"
                value={values.managerId}
                onChange={(e) => setField('managerId', e.target.value)}
                aria-invalid={invalid('managerId')}
                disabled={saving}
              >
                <option value="">Chưa chọn</option>
                {managerOptions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName}
                    {m.employeeCode ? ` (${m.employeeCode})` : ''}
                  </option>
                ))}
              </select>
            </Field>

            <Field id="address" label="Địa chỉ" full error={err('address')}>
              <textarea
                id="address"
                value={values.address}
                onChange={(e) => setField('address', e.target.value)}
                disabled={saving}
              />
            </Field>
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