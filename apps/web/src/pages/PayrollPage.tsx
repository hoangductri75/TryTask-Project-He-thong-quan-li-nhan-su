import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { ArrowLeft, Download, Plus, X } from 'lucide-react';
import { isAbortError } from '../api/http';
import { getPeriodExport } from '../api/payroll';
import ReportButtons from '../components/ReportButtons';
import {
  createPeriod,
  downloadPeriodCsv,
  finalizePeriod,
  generatePeriod,
  getPeriod,
  listPeriods,
  updatePeriodDays,
} from '../api/payroll';
import type { Payslip, PeriodDetail, PeriodSummary } from '../api/payroll';
import { useOrg } from '../org/useOrg';
import PayslipAdjustModal from '../components/PayslipAdjustModal';
import PayslipModal from '../components/PayslipModal';
import { useCan } from '../org/useCan';
import { formatVnd } from '../utils/money';
import { formatMonth, payrollErrorText, periodStatusLabels } from '../utils/payrollLabels';
import { todayVN } from '../utils/taskLabels';
import PersonLink from '../components/PersonLink';
import './PayrollPage.css';

// Hiển thị giờ Việt Nam
function formatWhen(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false });
}

// ===== Hộp thoại tạo kỳ lương =====
function CreatePeriodModal(props: {
  onClose: () => void;
  onCreated: (id: string, month: string) => void;
}) {
  const { onClose, onCreated } = props;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const currentMonth = todayVN().slice(0, 7);
  const [month, setMonth] = useState(currentMonth);
  const [days, setDays] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const closeDialog = () => dialogRef.current?.close();

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (!/^\d{4}-\d{2}$/.test(month)) {
      setError('Vui lòng chọn tháng.');
      return;
    }
    let standardDays: number | undefined;
    if (days.trim() !== '') {
      standardDays = Number(days);
      if (!Number.isInteger(standardDays) || standardDays < 1 || standardDays > 31) {
        setError('Ngày công chuẩn phải là số nguyên từ 1 đến 31.');
        return;
      }
    }

    setSaving(true);
    try {
      const { period } = await createPeriod(month, standardDays);
      onCreated(period.id, period.month);
    } catch (err) {
      setError(payrollErrorText(err));
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="modal modal--small"
      aria-labelledby="create-period-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) closeDialog();
      }}
    >
      <form className="modal-card" onSubmit={handleSubmit} noValidate>
        <div className="modal-header">
          <h2 id="create-period-title">Tạo kỳ lương</h2>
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
            <label htmlFor="period-month">Tháng</label>
            <input
              id="period-month"
              className="input"
              type="month"
              max={currentMonth}
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              disabled={saving}
            />
          </div>

          <div className="field">
            <label htmlFor="period-days">Ngày công chuẩn (để trống: tự tính số ngày thứ Hai đến thứ Sáu của tháng)</label>
            <input
              id="period-days"
              className="input"
              type="number"
              min={1}
              max={31}
              value={days}
              onChange={(e) => setDays(e.target.value)}
              disabled={saving}
            />
            <div className="field-hint">
              Tháng có ngày lễ thì nhập số ngày làm việc thực tế của công ty (ví dụ 20).
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-outline" onClick={closeDialog} disabled={saving}>
            Hủy
          </button>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Đang tạo...' : 'Tạo kỳ lương'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

// ===== Chi tiết một kỳ lương =====
type DetailLoaded = { key: string; data: PeriodDetail | null; error: string | null };

function PeriodDetailView(props: {
  periodId: string;
  canFinalize: boolean;
  onBack: () => void;
  onChanged: () => void;
}) {
  const { current } = useOrg();
  const { periodId, canFinalize, onBack, onChanged } = props;
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<DetailLoaded | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [days, setDays] = useState<string | null>(null); // null = chưa sửa ô ngày công chuẩn
  const [slip, setSlip] = useState<Payslip | null>(null);
  const [adjust, setAdjust] = useState<Payslip | null>(null);
  const can = useCan();

  const key = `${periodId}|${reload}`;
  const loading = result?.key !== key;

  useEffect(() => {
    const controller = new AbortController();

    getPeriod(periodId, controller.signal)
      .then((data) => setResult({ key, data, error: null }))
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setResult({ key, data: null, error: payrollErrorText(err) });
      });

    return () => controller.abort();
  }, [key, periodId]);

  // Thông báo thành công tự tắt sau 5 giây
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  const data = result?.data ?? null;
  const errorMessage = !loading ? (result?.error ?? null) : null;
  const draft = data?.period.status === 'DRAFT';

  // Chạy một thao tác, rồi luôn tải lại để thấy dữ liệu thật từ Backend
  const run = async (action: () => Promise<string | void>) => {
    setBusy(true);
    setActionError(null);
    try {
      const message = await action();
      if (message) setNotice(message);
    } catch (err) {
      setActionError(payrollErrorText(err));
    } finally {
      setBusy(false);
      setReload((c) => c + 1);
      onChanged();
    }
  };

  const handleGenerate = () => {
    if (!window.confirm('Tính lương sẽ thay thế các phiếu hiện có trong bản nháp này. Tiếp tục?')) return;
    void run(async () => {
      const r = await generatePeriod(periodId);
      return `Đã tính ${r.generated} phiếu lương.`;
    });
  };

  const handleFinalize = () => {
    if (
      !window.confirm(
        'Chốt kỳ lương? Sau khi chốt KHÔNG thể sửa hay tính lại, và nhân viên sẽ thấy phiếu lương của mình.',
      )
    ) {
      return;
    }
    void run(async () => {
      await finalizePeriod(periodId);
      return 'Đã chốt kỳ lương. Nhân viên đã có thể xem phiếu lương của mình.';
    });
  };

  const handleDays = () => {
    const value = Number(days);
    if (!Number.isInteger(value) || value < 1 || value > 31) {
      setActionError('Ngày công chuẩn phải là số nguyên từ 1 đến 31.');
      return;
    }
    void run(async () => {
      await updatePeriodDays(periodId, value);
      setDays(null);
      return 'Đã cập nhật ngày công chuẩn. Hãy bấm "Tính lương" để áp dụng.';
    });
  };

  const handleDownload = () => {
    if (!data) return;
    void run(async () => {
      await downloadPeriodCsv(periodId, data.period.month);
      return 'Đã tải file. File chứa dữ liệu lương: hãy lưu giữ cẩn thận và xóa khi không cần.';
    });
  };

  return (
    <div>
      <div className="page-header-row">
        <div className="page-header">
          <h1>{data ? `Bảng lương ${formatMonth(data.period.month)}` : 'Bảng lương'}</h1>
          <p>Chi tiết kỳ lương và các phiếu lương</p>
        </div>
        <button className="btn-outline btn-with-icon" onClick={onBack}>
          <ArrowLeft size={16} aria-hidden="true" /> Danh sách kỳ lương
        </button>
      </div>

      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}

      {actionError && (
        <div className="alert-error" role="alert">
          {actionError}
        </div>
      )}

      {result === null && <div className="empty-state">Đang tải...</div>}

      {errorMessage && (
        <div className="empty-state empty-state--error" role="alert">
          <h2>Không tải được kỳ lương</h2>
          <p>{errorMessage}</p>
          <button className="btn-outline state-action" onClick={() => setReload((c) => c + 1)}>
            Thử lại
          </button>
        </div>
      )}

      {!errorMessage && data && (
        <>
          {draft && (
            <div className="banner">
              Bản nháp: nhân viên chưa thấy phiếu lương cho đến khi Quản trị viên chốt kỳ này. Nên bấm
              "Tính lương" ngay trước khi chốt để số liệu mới nhất.
            </div>
          )}

          <div className="chips">
            <span className="chip">
              Trạng thái:{' '}
              <span
                className={`status-badge ${draft ? 'status-badge--pending' : 'status-badge--approved'}`}
              >
                {periodStatusLabels[data.period.status]}
              </span>
            </span>
            <span className="chip">Ngày công chuẩn: {data.period.standardDays}</span>
            <span className="chip">Số phiếu: {data.summary.employees}</span>
            <span className="chip">Tổng thu nhập: {formatVnd(data.summary.totalGross)}</span>
            <span className="chip">Tổng thực lĩnh: {formatVnd(data.summary.totalNet)}</span>
            {data.period.finalizedAt && (
              <span className="chip">Chốt lúc: {formatWhen(data.period.finalizedAt)}</span>
            )}
          </div>

          <div className="detail-actions">
            {draft && (
              <button className="btn-primary" onClick={handleGenerate} disabled={busy}>
                {busy ? 'Đang xử lý...' : 'Tính lương'}
              </button>
            )}
            {draft && canFinalize && (
              <button
                className="btn-outline"
                onClick={handleFinalize}
                disabled={busy || data.payslips.length === 0 || !data.period.generatedAt}
              >
                Chốt kỳ lương
              </button>
            )}
            {draft && !canFinalize && (
              <span className="field-hint">Chỉ Quản trị viên mới được chốt kỳ lương.</span>
            )}
            <button
              className="btn-outline btn-with-icon"
              onClick={handleDownload}
              disabled={busy || data.payslips.length === 0}
            >
              <Download size={16} aria-hidden="true" /> Tải file CSV
            </button>
            <ReportButtons
              disabled={busy || data.payslips.length === 0}
              load={async () => {
                const exp = await getPeriodExport(periodId);
                return {
                  title: `Bảng lương tháng ${exp.month.slice(5)}/${exp.month.slice(0, 4)}`,
                  subtitle: current?.name,
                  fileBase: `bang-luong-${exp.month}`,
                  headers: exp.headers,
                  rows: exp.rows,
                };
              }}
            />

            {draft && (
              <span className="days-edit">
                <label htmlFor="std-days">Ngày công chuẩn</label>
                <input
                  id="std-days"
                  className="input"
                  type="number"
                  min={1}
                  max={31}
                  value={days ?? String(data.period.standardDays)}
                  onChange={(e) => setDays(e.target.value)}
                  disabled={busy}
                />
                <button
                  className="btn-outline btn-small"
                  onClick={handleDays}
                  disabled={busy || days === null}
                >
                  Lưu
                </button>
              </span>
            )}
          </div>

          {data.payslips.length === 0 ? (
            <div className="empty-state">
              <h2>Chưa có phiếu lương</h2>
              <p>
                Hãy cấu hình lương cho nhân viên ở trang Nhân viên (biểu tượng ví), rồi quay lại bấm
                "Tính lương".
              </p>
            </div>
          ) : (
            <div className={`table-wrap ${loading ? 'is-loading' : ''}`} aria-busy={loading}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Mã NV</th>
                    <th>Nhân viên</th>
                    <th>Công</th>
                    <th className="money">Lương theo công</th>
                    <th className="money">Phụ cấp</th>
                    <th className="money">Khấu trừ</th>
                    <th className="money">Thực lĩnh</th>
                    <th>
                      <span className="sr-only">Chi tiết</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.payslips.map((p) => (
                    <tr key={p.id}>
                      <td className="mono">{p.employeeCode}</td>
                      <td className="cell-name">
                        <PersonLink id={p.employeeId}>{p.employeeName}</PersonLink>
                      </td>
                      <td>
                        {p.paidDays}/{p.standardDays}
                      </td>
                      <td className="money">{formatVnd(p.earnedBase)}</td>
                      <td className="money">{formatVnd(p.allowancesTotal)}</td>
                      <td className="money">{formatVnd(p.deductionsTotal)}</td>
                      <td className="money">
                        <strong>{formatVnd(p.netPay)}</strong>
                      </td>
                      <td>
                        <button className="btn-outline btn-small" onClick={() => setSlip(p)}>
                          Chi tiết
                        </button>
                        {data.period.status === 'DRAFT' && can('payroll.manage') && (
                          <button className="btn-outline btn-small" onClick={() => setAdjust(p)}>
                            Điều chỉnh
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {adjust && data && (
        <PayslipAdjustModal
          payslip={adjust}
          month={data.period.month}
          onClose={() => setAdjust(null)}
          onSaved={() => {
            setAdjust(null);
            setReload((c) => c + 1);
            setNotice('Đã lưu điều chỉnh phiếu lương.');
          }}
        />
      )}

      {slip && data && (
        <PayslipModal payslip={slip} month={data.period.month} onClose={() => setSlip(null)} />
      )}
    </div>
  );
}

// ===== Trang chính: danh sách kỳ lương, hoặc chi tiết khi có ?period=<id> =====
type ListLoaded = { key: string; periods: PeriodSummary[]; error: string | null };

export default function PayrollPage() {
  const { current } = useOrg();
  const canFinalize = !!current && current.permissions.includes('payroll.finalize');

  const [searchParams, setSearchParams] = useSearchParams();
  const periodId = searchParams.get('period');

  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<ListLoaded | null>(null);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const key = String(reload);
  const loading = result?.key !== key;

  useEffect(() => {
    const controller = new AbortController();

    listPeriods(controller.signal)
      .then((periods) => setResult({ key, periods, error: null }))
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setResult({ key, periods: [], error: payrollErrorText(err) });
      });

    return () => controller.abort();
  }, [key]);

  // Thông báo thành công tự tắt sau 4 giây
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  if (periodId) {
    return (
      <PeriodDetailView
        periodId={periodId}
        canFinalize={canFinalize}
        onBack={() => setSearchParams({})}
        onChanged={() => setReload((c) => c + 1)}
      />
    );
  }

  const periods = result?.periods ?? [];
  const errorMessage = !loading ? (result?.error ?? null) : null;

  return (
    <div>
      <div className="page-header-row">
        <div className="page-header">
          <h1>Bảng lương</h1>
          <p>Các kỳ lương theo tháng</p>
        </div>
        <button className="btn-primary btn-primary--inline" onClick={() => setCreating(true)}>
          <Plus size={16} aria-hidden="true" />
          Tạo kỳ lương
        </button>
      </div>

      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}

      {result === null && <div className="empty-state">Đang tải...</div>}

      {errorMessage && (
        <div className="empty-state empty-state--error" role="alert">
          <h2>Không tải được danh sách kỳ lương</h2>
          <p>{errorMessage}</p>
          <button className="btn-outline state-action" onClick={() => setReload((c) => c + 1)}>
            Thử lại
          </button>
        </div>
      )}

      {!errorMessage && result && periods.length === 0 && !loading && (
        <div className="empty-state">
          <h2>Chưa có kỳ lương nào</h2>
          <p>Bấm "Tạo kỳ lương" để bắt đầu.</p>
        </div>
      )}

      {!errorMessage && periods.length > 0 && (
        <div className={`table-wrap ${loading ? 'is-loading' : ''}`} aria-busy={loading}>
          <table className="table">
            <thead>
              <tr>
                <th>Kỳ lương</th>
                <th>Trạng thái</th>
                <th>Ngày công chuẩn</th>
                <th>Số phiếu</th>
                <th>Chốt lúc</th>
                <th>
                  <span className="sr-only">Mở</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {periods.map((p) => (
                <tr key={p.id}>
                  <td className="cell-name">{formatMonth(p.month)}</td>
                  <td>
                    <span
                      className={`status-badge ${
                        p.status === 'DRAFT' ? 'status-badge--pending' : 'status-badge--approved'
                      }`}
                    >
                      {periodStatusLabels[p.status]}
                    </span>
                  </td>
                  <td>{p.standardDays}</td>
                  <td>{p.payslipCount}</td>
                  <td>{formatWhen(p.finalizedAt)}</td>
                  <td>
                    <button
                      className="btn-outline btn-small"
                      onClick={() => setSearchParams({ period: p.id })}
                    >
                      Mở
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {creating && (
        <CreatePeriodModal
          onClose={() => setCreating(false)}
          onCreated={(id, month) => {
            setCreating(false);
            setNotice(`Đã tạo kỳ lương ${formatMonth(month)}.`);
            setReload((c) => c + 1);
            setSearchParams({ period: id });
          }}
        />
      )}
    </div>
  );
}