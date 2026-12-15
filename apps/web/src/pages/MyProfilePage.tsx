import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Camera, Pencil } from 'lucide-react';
import { ApiError } from '../api/http';
import LeaveOrgControl from '../components/LeaveOrgControl';
import { useOrg } from '../org/useOrg';
import { getMyEmployee } from '../api/employees';
import type { Employee, Gender } from '../api/employees';
import { fileUrl, revealNationalId, updateMyProfile, uploadAvatar, uploadCover } from '../api/profile';
import Avatar from '../components/Avatar';
import NationalIdField from '../components/NationalIdField';
import { formatDate, statusLabels } from '../utils/format';
import './MyProfilePage.css';

type State = { loading: boolean; employee: Employee | null; error: string | null };

const genderLabels = { MALE: 'Nam', FEMALE: 'Nữ', OTHER: 'Khác' } as const;

const serverTexts: Record<string, string> = {
  'So dien thoai khong hop le': 'Số điện thoại không hợp lệ.',
  'Ngay sinh khong hop le': 'Ngày sinh không hợp lệ.',
  'CCCD phai gom 12 chu so (hoac CMND 9 so)': 'CCCD phải gồm 12 chữ số (hoặc CMND cũ 9 số).',
  'Anh qua lon (toi da 8MB)': 'Ảnh quá lớn (tối đa 8MB).',
  'Chi nhan anh JPG, PNG, WEBP hoac GIF': 'Chỉ nhận ảnh JPG, PNG, WEBP hoặc GIF.',
};

function errorText(err: unknown): string {
  if (err instanceof ApiError) {
    const known = serverTexts[err.serverMessage ?? ''];
    if (known) return known;
    // Kèm mã lỗi và nội dung máy chủ trả về để dễ tìm nguyên nhân
    return `${err.message} (mã ${err.status}${err.serverMessage ? `: ${err.serverMessage}` : ''})`;
  }
  return 'Đã xảy ra lỗi không xác định.';
}

export default function MyProfilePage() {
  const [state, setState] = useState<State>({ loading: true, employee: null, error: null });
  const { current: currentOrg, loading: orgLoading } = useOrg();
  const orgId = currentOrg?.id ?? null;

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState<Gender | ''>('');
  const [nationalId, setNationalId] = useState('');

  const avatarInput = useRef<HTMLInputElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (orgLoading || !orgId) return;
    let cancelled = false;

    getMyEmployee()
      .then((employee) => {
        if (!cancelled) setState({ loading: false, employee, error: null });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setState({ loading: false, employee: null, error: errorText(err) });
      });

    return () => {
      cancelled = true;
    };
  }, [orgId, orgLoading]);

  const { loading, employee, error } = state;

  const startEdit = () => {
    if (!employee) return;
    setFullName(employee.fullName);
    setPhone(employee.phone ?? '');
    setAddress(employee.address ?? '');
    setDateOfBirth(employee.dateOfBirth ?? '');
    setGender(employee.gender ?? '');
    setNationalId('');
    setFormError(null);
    setEditing(true);
    if (employee.nationalIdMasked) {
      // Chính chủ luôn xem được số của mình
      revealNationalId(employee.id).then((v) => setNationalId(v ?? '')).catch(() => undefined);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (fullName.trim() === '') {
      setFormError('Vui lòng nhập họ tên.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const updated = await updateMyProfile({
        fullName: fullName.trim(),
        phone: phone.trim() === '' ? null : phone.trim(),
        address: address.trim() === '' ? null : address.trim(),
        dateOfBirth: dateOfBirth === '' ? null : dateOfBirth,
        gender: gender === '' ? null : gender,
        nationalId: nationalId.trim() === '' ? null : nationalId.trim(),
      });
      setState({ loading: false, employee: updated, error: null });
      setEditing(false);
      setNotice('Đã cập nhật thông tin cá nhân.');
    } catch (err) {
      setFormError(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const handleImage = async (file: File | undefined, kind: 'avatar' | 'cover') => {
    if (!file || !employee) return;
    setNotice(null);
    setFormError(null);
    try {
      const url = kind === 'avatar' ? await uploadAvatar(file) : await uploadCover(file);
      setState({
        loading: false,
        error: null,
        employee: { ...employee, ...(kind === 'avatar' ? { avatarUrl: url } : { coverUrl: url }) },
      });
      if (kind === 'avatar') window.dispatchEvent(new Event('trytask:profile-changed'));
      setNotice(kind === 'avatar' ? 'Đã đổi ảnh đại diện.' : 'Đã đổi ảnh bìa.');
    } catch (err) {
      setFormError(errorText(err));
    }
  };

  const cover = fileUrl(employee?.coverUrl);

  return (
    <div>
      <div className="page-header">
        <h1>Hồ sơ của tôi</h1>
        <p>Thông tin nhân sự gắn với tài khoản của bạn</p>
      </div>

      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}

      {loading && <div className="empty-state">Đang tải...</div>}

      {!loading && error && (
        <div className="empty-state empty-state--error" role="alert">
          <h2>Không tải được hồ sơ</h2>
          <p>{error}</p>
        </div>
      )}

      {!loading && !error && !employee && (
        <div className="empty-state">
          <h2>Tài khoản chưa liên kết hồ sơ nhân viên</h2>
          <p>Hãy liên hệ bộ phận nhân sự nếu bạn cần được liên kết hồ sơ.</p>
        </div>
      )}

      {!loading && !error && employee && (
        <div className="profile-card profile-card--cover">
          <div className="profile-cover" style={cover ? { backgroundImage: `url(${cover})` } : undefined}>
            <button type="button" className="profile-cover-btn" onClick={() => coverInput.current?.click()}>
              <Camera size={16} /> Đổi ảnh bìa
            </button>
            <input
              ref={coverInput}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              hidden
              onChange={(e) => {
                void handleImage(e.target.files?.[0], 'cover');
                e.target.value = '';
              }}
            />
          </div>

          <div className="profile-head profile-head--over">
            <div className="profile-avatar-wrap">
              <Avatar name={employee.fullName} url={employee.avatarUrl} size={96} />
              <button
                type="button"
                className="profile-avatar-btn"
                aria-label="Đổi ảnh đại diện"
                onClick={() => avatarInput.current?.click()}
              >
                <Camera size={14} />
              </button>
              <input
                ref={avatarInput}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                hidden
                onChange={(e) => {
                  void handleImage(e.target.files?.[0], 'avatar');
                  e.target.value = '';
                }}
              />
            </div>
            <div className="profile-head-text">
              <div className="profile-name">{employee.fullName}</div>
              <span className={`status-badge status-badge--${employee.status.toLowerCase()}`}>
                {statusLabels[employee.status]}
              </span>
            </div>
            {!editing && (
              <button type="button" className="btn-outline profile-edit-btn" onClick={startEdit}>
                <Pencil size={14} /> Sửa thông tin
              </button>
            )}
          </div>

          {formError && !editing && (
            <div className="alert-error" role="alert">
              {formError}
            </div>
          )}

          {editing ? (
            <form className="profile-form" onSubmit={handleSave} noValidate>
              {formError && (
                <div className="alert-error" role="alert">
                  {formError}
                </div>
              )}
              <div className="field">
                <label htmlFor="pf-name">Họ và tên</label>
                <input id="pf-name" className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="pf-phone">Số điện thoại</label>
                <input id="pf-phone" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="pf-dob">Ngày sinh</label>
                <input id="pf-dob" type="date" className="input" value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="pf-gender">Giới tính</label>
                <select id="pf-gender" className="select" value={gender} onChange={(e) => setGender(e.target.value as Gender | '')}>
                  <option value="">Chưa chọn</option>
                  <option value="MALE">Nam</option>
                  <option value="FEMALE">Nữ</option>
                  <option value="OTHER">Khác</option>
                </select>
              </div>
              <div className="field profile-form-wide">
                <label htmlFor="pf-nid">Số CCCD</label>
                <input id="pf-nid" className="input" inputMode="numeric" maxLength={12} placeholder="12 chữ số" value={nationalId} onChange={(e) => setNationalId(e.target.value.replace(/\D/g, ''))} />
              </div>
              <div className="field profile-form-wide">
                <label htmlFor="pf-address">Địa chỉ</label>
                <input id="pf-address" className="input" value={address} onChange={(e) => setAddress(e.target.value)} />
              </div>
              <div className="profile-form-actions">
                <button type="button" className="btn-outline" onClick={() => setEditing(false)} disabled={saving}>
                  Hủy
                </button>
                <button type="submit" className="btn-primary" disabled={saving}>
                  {saving ? 'Đang lưu...' : 'Lưu'}
                </button>
              </div>
            </form>
          ) : (
            <div className="profile-sections">
              <section className="profile-section">
                <h3>Thông tin cá nhân</h3>
                <dl className="profile-grid">
                  <div><dt>Email</dt><dd>{employee.email}</dd></div>
                  <div><dt>Số điện thoại</dt><dd>{employee.phone ?? '—'}</dd></div>
                  <div><dt>Ngày sinh</dt><dd>{formatDate(employee.dateOfBirth)}</dd></div>
                  <div><dt>Giới tính</dt><dd>{employee.gender ? genderLabels[employee.gender] : '—'}</dd></div>
                  <div><dt>Số CCCD</dt><dd><NationalIdField employeeId={employee.id} masked={employee.nationalIdMasked} /></dd></div>
                  <div className="profile-grid-wide"><dt>Địa chỉ</dt><dd>{employee.address ?? '—'}</dd></div>
                </dl>
              </section>
              <section className="profile-section">
                <h3>Công việc</h3>
                <dl className="profile-grid">
                  <div><dt>Mã nhân viên</dt><dd>{employee.employeeCode}</dd></div>
                  <div><dt>Ngày vào làm</dt><dd>{formatDate(employee.hireDate)}</dd></div>
                  <div><dt>Phòng ban</dt><dd>{employee.department?.name ?? '—'}</dd></div>
                  <div><dt>Chức vụ</dt><dd>{employee.position?.title ?? '—'}</dd></div>
                  <div><dt>Quản lý trực tiếp</dt><dd>{employee.manager?.fullName ?? '—'}</dd></div>
                </dl>
              </section>
            </div>
          )}
          <LeaveOrgControl />
        </div>
      )}
    </div>
  );
}
