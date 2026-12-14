import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Lock } from 'lucide-react';
import { ApiError, isAbortError } from '../api/http';
import {
  clearPayToken,
  getMyPayroll,
  getPinStatus,
  hasPayToken,
  resetPin,
  setPin,
  verifyPin,
} from '../api/payroll';
import type { MyPayroll } from '../api/payroll';
import PayslipCard from '../components/PayslipCard';
import { formatVnd } from '../utils/money';
import { formatMonth, payrollErrorText } from '../utils/payrollLabels';
import './MyPayslipsPage.css';

type Gate = 'checking' | 'setup' | 'enter' | 'open';

const pinTexts: Record<string, string> = {
  'Ma PIN khong dung': 'Mã PIN không đúng.',
  'Ma PIN hien tai khong dung': 'Mã PIN hiện tại không đúng.',
  'Ma PIN bi khoa tam thoi, vui long thu lai sau': 'Mã PIN đang bị khóa tạm thời, vui lòng thử lại sau.',
  'Nhap sai qua nhieu lan, ma PIN bi khoa 15 phut': 'Nhập sai quá nhiều lần, mã PIN bị khóa 15 phút.',
  'Mat khau khong dung': 'Mật khẩu không đúng.',
  'Ma PIN gom dung 6 chu so': 'Mã PIN gồm đúng 6 chữ số.',
};

function pinError(err: unknown): string {
  if (err instanceof ApiError) return pinTexts[err.serverMessage ?? ''] ?? err.message;
  return 'Đã xảy ra lỗi không xác định.';
}

const onlyDigits = (s: string) => s.replace(/\D/g, '').slice(0, 6);

function PinGate({
  mode,
  canReset,
  onDone,
}: {
  mode: 'setup' | 'enter';
  canReset: boolean;
  onDone: () => void;
}) {
  const [pin, setPinText] = useState('');
  const [confirm, setConfirm] = useState('');
  const [password, setPassword] = useState('');
  const [forgot, setForgot] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!/^\d{6}$/.test(pin)) {
      setError('Mã PIN gồm đúng 6 chữ số.');
      return;
    }
    if ((mode === 'setup' || forgot) && pin !== confirm) {
      setError('Hai lần nhập mã PIN không khớp.');
      return;
    }
    setBusy(true);
    try {
      if (forgot) await resetPin(password, pin);
      else if (mode === 'setup') await setPin(pin);
      else await verifyPin(pin);
      onDone();
    } catch (err) {
      setError(pinError(err));
      setBusy(false);
    }
  };

  const title = forgot ? 'Đặt lại mã PIN' : mode === 'setup' ? 'Tạo mã PIN xem lương' : 'Nhập mã PIN để xem lương';

  return (
    <form className="pin-gate" onSubmit={submit} noValidate>
      <Lock size={28} aria-hidden="true" />
      <h2>{title}</h2>
      <p>
        {mode === 'setup' && !forgot
          ? 'Thông tin lương rất nhạy cảm. Hãy tạo mã PIN gồm 6 chữ số, bạn sẽ nhập mã này mỗi lần xem lương.'
          : forgot
            ? 'Nhập mật khẩu đăng nhập để đặt mã PIN mới.'
            : 'Mã PIN gồm 6 chữ số do bạn tạo.'}
      </p>
      {error && (
        <div className="alert-error" role="alert">
          {error}
        </div>
      )}
      {forgot && (
        <div className="field">
          <label htmlFor="pin-password">Mật khẩu đăng nhập</label>
          <input
            id="pin-password"
            className="input"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
      )}
      <div className="field">
        <label htmlFor="pin-input">{forgot || mode === 'setup' ? 'Mã PIN mới' : 'Mã PIN'}</label>
        <input
          id="pin-input"
          className="input pin-input"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={6}
          value={pin}
          onChange={(e) => setPinText(onlyDigits(e.target.value))}
          autoFocus
        />
      </div>
      {(mode === 'setup' || forgot) && (
        <div className="field">
          <label htmlFor="pin-confirm">Nhập lại mã PIN</label>
          <input
            id="pin-confirm"
            className="input pin-input"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            value={confirm}
            onChange={(e) => setConfirm(onlyDigits(e.target.value))}
          />
        </div>
      )}
      <button type="submit" className="btn-primary" disabled={busy}>
        {busy ? 'Đang xử lý...' : mode === 'setup' && !forgot ? 'Tạo mã PIN' : forgot ? 'Đặt lại' : 'Mở khóa'}
      </button>
      {mode === 'enter' && canReset && (
        <button type="button" className="link-btn" onClick={() => setForgot(!forgot)}>
          {forgot ? 'Quay lại nhập PIN' : 'Quên mã PIN?'}
        </button>
      )}
    </form>
  );
}

export default function MyPayslipsPage() {
  const [gate, setGate] = useState<Gate>('checking');
  const [canReset, setCanReset] = useState(false);
  const [data, setData] = useState<MyPayroll | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  // Bước 1: xem đã có mã PIN và còn mở khóa không
  useEffect(() => {
    let cancelled = false;
    getPinStatus()
      .then((s) => {
        if (cancelled) return;
        setCanReset(s.canResetWithPassword);
        setGate(!s.hasPin ? 'setup' : hasPayToken() ? 'open' : 'enter');
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(payrollErrorText(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Bước 2: đã mở khóa thì tải dữ liệu lương
  const load = useCallback(
    (signal: AbortSignal) => {
      getMyPayroll(signal)
        .then((d) => {
          setData(d);
          setError(null);
        })
        .catch((err: unknown) => {
          if (isAbortError(err)) return;
          if (err instanceof ApiError && err.status === 403 && err.serverMessage === 'Can nhap ma PIN de xem luong') {
            clearPayToken();
            setGate('enter');
            return;
          }
          setError(payrollErrorText(err));
        });
    },
    [],
  );

  useEffect(() => {
    if (gate !== 'open') return;
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [gate, reload, load]);

  const lock = () => {
    clearPayToken();
    setData(undefined);
    setGate('enter');
  };

  const payslips = data?.payslips ?? [];
  const selected = payslips.find((p) => p.month === month) ?? payslips[0] ?? null;

  return (
    <div>
      <div className="page-header">
        <h1>Lương của tôi</h1>
        <p>Thu nhập tháng này và lịch sử các tháng trước</p>
      </div>

      {error && (
        <div className="empty-state empty-state--error" role="alert">
          <h2>Không tải được dữ liệu lương</h2>
          <p>{error}</p>
          <button className="btn-outline state-action" onClick={() => setReload((c) => c + 1)}>
            Thử lại
          </button>
        </div>
      )}

      {!error && gate === 'checking' && <div className="empty-state">Đang tải...</div>}

      {!error && (gate === 'setup' || gate === 'enter') && (
        <PinGate
          mode={gate}
          canReset={canReset}
          onDone={() => {
            setGate('open');
            setReload((c) => c + 1);
          }}
        />
      )}

      {!error && gate === 'open' && data === undefined && <div className="empty-state">Đang tải...</div>}

      {!error && gate === 'open' && data === null && (
        <div className="empty-state">
          <h2>Tài khoản chưa liên kết hồ sơ nhân viên</h2>
          <p>Hãy liên hệ bộ phận nhân sự để được liên kết hồ sơ.</p>
        </div>
      )}

      {!error && gate === 'open' && data && (
        <div className="my-pay">
          <div className="my-pay-toolbar">
            <button type="button" className="btn-outline" onClick={lock}>
              <Lock size={14} aria-hidden="true" /> Khóa lại
            </button>
          </div>

          {data.config ? (
            <div className="my-pay-config">
              <span className="chip">Lương cơ bản: {formatVnd(data.config.baseSalary)}</span>
              <span className="chip">Công chuẩn: {data.config.workDaysPerMonth ?? data.estimate?.standardDays ?? '—'}/tháng</span>
              <span className="chip">{data.config.hoursPerDay} giờ/ngày</span>
              {data.config.attendanceBonus > 0 && (
                <span className="chip">Thưởng chuyên cần: {formatVnd(data.config.attendanceBonus)}</span>
              )}
            </div>
          ) : (
            <div className="empty-state">
              <h2>Chưa có cấu hình lương</h2>
              <p>Bộ phận nhân sự hoặc kế toán sẽ thiết lập lương cho bạn.</p>
            </div>
          )}

          {data.estimate && (
            <section>
              <h2 className="my-pay-title">Tháng này (tạm tính đến hôm nay): {formatMonth(data.estimate.month)}</h2>
              <PayslipCard payslip={{ id: 'estimate', employeeId: '', employeeCode: '', employeeName: '', ...data.estimate }} />
              <p className="field-hint">
                Số liệu tạm tính theo ngày công đã chấm và nghỉ đã duyệt, có thể thay đổi khi kỳ lương được chốt.
              </p>
            </section>
          )}

          <section>
            <h2 className="my-pay-title">Lịch sử lương</h2>
            {payslips.length === 0 ? (
              <div className="empty-state">
                <h2>Chưa có phiếu lương nào</h2>
                <p>Phiếu lương sẽ hiển thị ở đây sau khi kỳ lương được chốt.</p>
              </div>
            ) : (
              <>
                <table className="my-pay-table">
                  <thead>
                    <tr>
                      <th>Tháng</th>
                      <th>Công</th>
                      <th>Khấu trừ</th>
                      <th>Thực lĩnh</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payslips.map((p) => (
                      <tr
                        key={p.month}
                        className={p.month === selected?.month ? 'is-selected' : undefined}
                        onClick={() => setMonth(p.month)}
                      >
                        <td>{formatMonth(p.month)}</td>
                        <td>
                          {p.paidDays}/{p.standardDays}
                        </td>
                        <td>{formatVnd(p.deductionsTotal)}</td>
                        <td>{formatVnd(p.netPay)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {selected && (
                  <>
                    <h3 className="my-pay-title">Chi tiết {formatMonth(selected.month)}</h3>
                    <PayslipCard payslip={selected} />
                  </>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
