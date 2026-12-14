import { useEffect, useRef, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { adjustPayslip } from '../api/payroll';
import type { ItemType, Payslip } from '../api/payroll';
import { formatMoneyInput, formatVnd, parseMoney } from '../utils/money';
import { formatMonth, itemTypeLabels, payrollErrorText } from '../utils/payrollLabels';
import './EmployeeFormModal.css';

type Props = { payslip: Payslip; month: string; onClose: () => void; onSaved: () => void };
type Row = { key: number; type: ItemType; name: string; amountText: string };
let nextKey = 1;

// Kế toán chỉnh tay số công và thêm các khoản cộng/trừ cho riêng phiếu lương này
export default function PayslipAdjustModal({ payslip, month, onClose, onSaved }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [daysText, setDaysText] = useState(
    payslip.manualPaidDays !== null && payslip.manualPaidDays !== undefined ? String(payslip.manualPaidDays) : '',
  );
  const [rows, setRows] = useState<Row[]>(
    payslip.items
      .filter((i) => i.manual)
      .map((i) => ({ key: nextKey++, type: i.type, name: i.name, amountText: formatMoneyInput(i.amount) })),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const update = (key: number, patch: Partial<Row>) =>
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const save = async () => {
    setError(null);
    let paidDays: number | null | undefined = undefined;
    if (daysText.trim() === '') {
      paidDays = null;
    } else {
      const n = Number(daysText.replace(',', '.'));
      if (!Number.isFinite(n) || n < 0 || n > payslip.standardDays) {
        setError(`Số công phải từ 0 đến ${payslip.standardDays}.`);
        return;
      }
      paidDays = n;
    }
    const items = [];
    for (const r of rows) {
      if (r.name.trim() === '') {
        setError('Mỗi khoản cần có tên.');
        return;
      }
      items.push({ type: r.type, name: r.name.trim(), amount: parseMoney(r.amountText) });
    }
    setSaving(true);
    try {
      await adjustPayslip(payslip.id, { paidDays, items });
      onSaved();
    } catch (err) {
      setError(payrollErrorText(err));
      setSaving(false);
    }
  };

  const close = () => dialogRef.current?.close();

  return (
    <dialog
      ref={dialogRef}
      className="modal"
      aria-labelledby="adjust-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) close();
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <h2 id="adjust-title">
            Điều chỉnh {formatMonth(month)}: {payslip.employeeName}
          </h2>
          <button type="button" className="icon-btn" aria-label="Đóng" onClick={close}>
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
            <label htmlFor="adj-days">Số công tính lương (để trống: tự tính từ chấm công và nghỉ phép)</label>
            <input
              id="adj-days"
              className="input"
              inputMode="decimal"
              placeholder={`Tự tính: ${payslip.manualPaidDays == null ? payslip.paidDays : '—'} / ${payslip.standardDays}`}
              value={daysText}
              onChange={(e) => setDaysText(e.target.value)}
              disabled={saving}
            />
            <div className="field-hint">
              Có thể nhập số lẻ, ví dụ nghỉ đi công tác hưởng 50% lương thì nhập 0,5 cho ngày đó. Muốn quay lại số tự
              tính, xóa ô này, lưu, rồi bấm "Tính lương" lại.
            </div>
          </div>

          <h3 className="salary-section-title">Khoản cộng/trừ nhập tay</h3>
          {rows.map((r) => (
            <div className="salary-row" key={r.key}>
              <select
                className="select"
                aria-label="Loại khoản"
                value={r.type}
                onChange={(e) => update(r.key, { type: e.target.value as ItemType })}
                disabled={saving}
              >
                <option value="ALLOWANCE">{itemTypeLabels.ALLOWANCE}</option>
                <option value="DEDUCTION">{itemTypeLabels.DEDUCTION}</option>
              </select>
              <input
                className="input"
                aria-label="Tên khoản"
                placeholder="Tên khoản (ví dụ: Thưởng dự án)"
                maxLength={100}
                value={r.name}
                onChange={(e) => update(r.key, { name: e.target.value })}
                disabled={saving}
              />
              <input
                className="input"
                aria-label="Số tiền"
                inputMode="numeric"
                placeholder="Số tiền"
                value={r.amountText}
                onChange={(e) => update(r.key, { amountText: formatMoneyInput(parseMoney(e.target.value)) })}
                disabled={saving}
              />
              <button
                type="button"
                className="icon-btn"
                aria-label="Xóa khoản này"
                onClick={() => setRows((prev) => prev.filter((x) => x.key !== r.key))}
                disabled={saving}
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
          <div className="row-actions">
            <button
              type="button"
              className="btn-outline btn-small"
              onClick={() => setRows((p) => [...p, { key: nextKey++, type: 'ALLOWANCE', name: '', amountText: '' }])}
              disabled={saving || rows.length >= 10}
            >
              <Plus size={14} aria-hidden="true" /> Thêm khoản
            </button>
          </div>
          <p className="field-hint">Thực lĩnh hiện tại: {formatVnd(payslip.netPay)} (sẽ tính lại sau khi lưu).</p>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn-outline" onClick={close} disabled={saving}>
            Hủy
          </button>
          <button type="button" className="btn-primary" onClick={save} disabled={saving}>
            {saving ? 'Đang lưu...' : 'Lưu điều chỉnh'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
