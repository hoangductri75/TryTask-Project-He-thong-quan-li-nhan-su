import { useEffect, useState } from 'react';
import { isAbortError } from '../api/http';
import { getMyPayslips } from '../api/payroll';
import type { MyPayslip } from '../api/payroll';
import PayslipCard from '../components/PayslipCard';
import { formatMonth, payrollErrorText } from '../utils/payrollLabels';

// null = tài khoản chưa liên kết hồ sơ nhân viên
type Loaded = { key: string; payslips: MyPayslip[] | null; error: string | null };

export default function MyPayslipsPage() {
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<Loaded | null>(null);
  const [month, setMonth] = useState<string | null>(null);

  const key = String(reload);
  const loading = result?.key !== key;

  useEffect(() => {
    const controller = new AbortController();

    getMyPayslips(controller.signal)
      .then((payslips) => setResult({ key, payslips, error: null }))
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setResult({ key, payslips: [], error: payrollErrorText(err) });
      });

    return () => controller.abort();
  }, [key]);

  const payslips = result?.payslips ?? [];
  const errorMessage = !loading ? (result?.error ?? null) : null;
  const selected = payslips.find((p) => p.month === month) ?? payslips[0] ?? null;

  return (
    <div>
      <div className="page-header">
        <h1>Phiếu lương của tôi</h1>
        <p>Các phiếu lương đã được chốt</p>
      </div>

      {result === null && <div className="empty-state">Đang tải...</div>}

      {errorMessage && (
        <div className="empty-state empty-state--error" role="alert">
          <h2>Không tải được phiếu lương</h2>
          <p>{errorMessage}</p>
          <button className="btn-outline state-action" onClick={() => setReload((c) => c + 1)}>
            Thử lại
          </button>
        </div>
      )}

      {!errorMessage && result && result.payslips === null && (
        <div className="empty-state">
          <h2>Tài khoản chưa liên kết hồ sơ nhân viên</h2>
          <p>Hãy liên hệ bộ phận nhân sự để được liên kết hồ sơ.</p>
        </div>
      )}

      {!errorMessage && result && result.payslips !== null && payslips.length === 0 && (
        <div className="empty-state">
          <h2>Chưa có phiếu lương nào</h2>
          <p>Phiếu lương sẽ hiển thị ở đây sau khi kỳ lương được chốt.</p>
        </div>
      )}

      {!errorMessage && selected && (
        <div style={{ maxWidth: 560 }}>
          <div className="field">
            <label htmlFor="payslip-month">Chọn tháng</label>
            <select
              id="payslip-month"
              className="select"
              value={selected.month}
              onChange={(e) => setMonth(e.target.value)}
            >
              {payslips.map((p) => (
                <option key={p.month} value={p.month}>
                  {formatMonth(p.month)}
                </option>
              ))}
            </select>
          </div>

          <PayslipCard payslip={selected} />
        </div>
      )}
    </div>
  );
}