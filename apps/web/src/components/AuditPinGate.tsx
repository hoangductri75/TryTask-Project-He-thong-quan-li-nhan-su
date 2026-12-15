import { useState } from 'react';
import type { FormEvent } from 'react';
import { Lock } from 'lucide-react';
import { ApiError } from '../api/http';
import { resetAuditPin, setAuditPin, verifyAuditPin } from '../api/audit';
import '../pages/MyPayslipsPage.css';

const pinTexts: Record<string, string> = {
  'Ma PIN khong dung': 'Mã PIN không đúng.',
  'Ma PIN hien tai khong dung': 'Mã PIN hiện tại không đúng.',
  'Ma PIN bi khoa tam thoi, vui long thu lai sau': 'Mã PIN đang bị khóa tạm thời, vui lòng thử lại sau.',
  'Nhap sai qua nhieu lan, ma PIN bi khoa 15 phut': 'Nhập sai quá nhiều lần, mã PIN bị khóa 15 phút.',
  'Mat khau khong dung': 'Mật khẩu không đúng.',
  'Ma PIN gom dung 6 chu so': 'Mã PIN gồm đúng 6 chữ số.',
  'Ban khong co quyen thuc hien thao tac nay': 'Chỉ chủ sở hữu tổ chức mới dùng được mã PIN này.',
};
const onlyDigits = (s: string) => s.replace(/\D/g, '').slice(0, 6);

type Mode = 'setup' | 'enter' | 'change';

// Cổng nhập mã PIN nhật ký: mã do chủ sở hữu tổ chức đặt, dùng chung cho dữ liệu nhật ký của tổ chức
export default function AuditPinGate({
  orgId,
  mode,
  canReset,
  onDone,
  onCancel,
}: {
  orgId: string;
  mode: Mode;
  canReset: boolean;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const [pin, setPin] = useState('');
  const [current, setCurrent] = useState('');
  const [confirm, setConfirm] = useState('');
  const [password, setPassword] = useState('');
  const [forgot, setForgot] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const newPin = mode === 'setup' || mode === 'change' || forgot;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!/^\d{6}$/.test(pin) || (mode === 'change' && !forgot && !/^\d{6}$/.test(current))) {
      setError('Mã PIN gồm đúng 6 chữ số.');
      return;
    }
    if (newPin && pin !== confirm) {
      setError('Hai lần nhập mã PIN không khớp.');
      return;
    }
    setBusy(true);
    try {
      if (forgot) await resetAuditPin(orgId, password, pin);
      else if (mode === 'setup') await setAuditPin(orgId, pin);
      else if (mode === 'change') await setAuditPin(orgId, pin, current);
      else await verifyAuditPin(orgId, pin);
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? (pinTexts[err.serverMessage ?? ''] ?? err.message) : 'Đã xảy ra lỗi.');
      setBusy(false);
    }
  };

  const title = forgot
    ? 'Đặt lại mã PIN nhật ký'
    : mode === 'setup'
      ? 'Tạo mã PIN nhật ký'
      : mode === 'change'
        ? 'Đổi mã PIN nhật ký'
        : 'Nhập mã PIN để xem nhật ký';

  return (
    <form className="pin-gate" onSubmit={submit} noValidate>
      <Lock size={28} aria-hidden="true" />
      <h2>{title}</h2>
      <p>
        {mode === 'setup' && !forgot
          ? 'Nhật ký ghi lại mọi thao tác trong tổ chức. Hãy tạo mã PIN gồm 6 chữ số cho dữ liệu này, bạn sẽ nhập mã mỗi lần xem nhật ký.'
          : forgot
            ? 'Nhập mật khẩu đăng nhập để đặt mã PIN mới.'
            : mode === 'change'
              ? 'Nhập mã PIN hiện tại và mã PIN mới.'
              : 'Mã PIN gồm 6 chữ số do chủ sở hữu tổ chức đặt.'}
      </p>
      {error && (
        <div className="alert-error" role="alert">
          {error}
        </div>
      )}
      {forgot && (
        <div className="field">
          <label htmlFor="ap-password">Mật khẩu đăng nhập</label>
          <input id="ap-password" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
      )}
      {mode === 'change' && !forgot && (
        <div className="field">
          <label htmlFor="ap-current">Mã PIN hiện tại</label>
          <input id="ap-current" className="input pin-input" type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={current} onChange={(e) => setCurrent(onlyDigits(e.target.value))} autoFocus />
        </div>
      )}
      <div className="field">
        <label htmlFor="ap-pin">{newPin ? 'Mã PIN mới' : 'Mã PIN'}</label>
        <input id="ap-pin" className="input pin-input" type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={(e) => setPin(onlyDigits(e.target.value))} autoFocus={mode !== 'change'} />
      </div>
      {newPin && (
        <div className="field">
          <label htmlFor="ap-confirm">Nhập lại mã PIN</label>
          <input id="ap-confirm" className="input pin-input" type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={confirm} onChange={(e) => setConfirm(onlyDigits(e.target.value))} />
        </div>
      )}
      <button type="submit" className="btn-primary" disabled={busy}>
        {busy ? 'Đang xử lý...' : mode === 'setup' && !forgot ? 'Tạo mã PIN' : mode === 'change' && !forgot ? 'Đổi mã PIN' : forgot ? 'Đặt lại' : 'Mở khóa'}
      </button>
      {(mode === 'enter' || mode === 'change') && canReset && (
        <button type="button" className="link-btn" onClick={() => setForgot(!forgot)}>
          {forgot ? 'Quay lại' : 'Quên mã PIN?'}
        </button>
      )}
      {onCancel && (
        <button type="button" className="link-btn" onClick={onCancel}>
          Hủy
        </button>
      )}
    </form>
  );
}
