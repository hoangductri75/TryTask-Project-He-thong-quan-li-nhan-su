import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import type { Employee } from '../api/employees';
import { getSalary, saveSalary } from '../api/payroll';
import type { ItemKind, ItemType, SalaryItem } from '../api/payroll';
import { formatMoneyInput, formatVnd, parseMoney } from '../utils/money';
import {
  SALARY_LIMITS,
  bpsToPercentText,
  itemTypeLabels,
  payrollErrorText,
  percentTextToBps,
  previewAmounts,
} from '../utils/payrollLabels';
import './EmployeeFormModal.css';
import './SalaryModal.css';

type Props = {
  employee: Employee;
  onClose: () => void;
  onSaved: (message: string) => void;
};

// Một dòng phụ cấp hoặc khấu trừ trong form; giá trị luôn là chữ người dùng gõ
type Row = { key: number; type: ItemType; name: string; kind: ItemKind; valueText: string };

let nextKey = 1;

// Đổi một dòng form thành dữ liệu gửi đi; trả null nếu dòng chưa hợp lệ
function rowToItem(row: Row): SalaryItem | null {
  const name = row.name.trim();
  if (name === '') return null;

  if (row.kind === 'FIXED') {
    const value = parseMoney(row.valueText);
    if (value > SALARY_LIMITS.maxFixed) return null;
    return { type: row.type, name, kind: 'FIXED', value };
  }

  const bps = percentTextToBps(row.valueText);
  if (bps === null || bps > SALARY_LIMITS.maxPercentBps) return null;
  return { type: row.type, name, kind: 'PERCENT', value: bps };
}

export default function SalaryModal({ employee, onClose, onSaved }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [loading, setLoading] = useState(true);
  const [baseText, setBaseText] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  // Nạp cấu hình lương hiện có (nếu đã có)
  useEffect(() => {
    let cancelled = false;

    getSalary(employee.id)
      .then(({ profile }) => {
        if (cancelled) return;
        if (profile) {
          setBaseText(formatMoneyInput(profile.baseSalary));
          setRows(
            profile.items.map((item) => ({
              key: nextKey++,
              type: item.type,
              name: item.name,
              kind: item.kind,
              valueText:
                item.kind === 'FIXED' ? formatMoneyInput(item.value) : bpsToPercentText(item.value),
            })),
          );
        }
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(payrollErrorText(err));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [employee.id]);

  const closeDialog = () => dialogRef.current?.close();

  const updateRow = (key: number, patch: Partial<Row>) =>
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const addRow = (type: ItemType) =>
    setRows((prev) => [...prev, { key: nextKey++, type, name: '', kind: 'FIXED', valueText: '' }]);

  const removeRow = (key: number) => setRows((prev) => prev.filter((r) => r.key !== key));

  // Xem trước: bỏ qua các dòng chưa hợp lệ
  const baseSalary = parseMoney(baseText);
  const validItems = rows.map(rowToItem).filter((i): i is SalaryItem => i !== null);
  const preview = previewAmounts(baseSalary, validItems);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (baseSalary > SALARY_LIMITS.maxBase) {
      setError(`Lương cơ bản tối đa ${formatVnd(SALARY_LIMITS.maxBase)}.`);
      return;
    }
    const items: SalaryItem[] = [];
    for (let i = 0; i < rows.length; i++) {
      const item = rowToItem(rows[i]);
      if (!item) {
        setError(
          `Khoản thứ ${i + 1} chưa hợp lệ: cần có tên; số tiền tối đa ${formatVnd(
            SALARY_LIMITS.maxFixed,
          )}; phần trăm từ 0 đến 50 (ví dụ 10,5).`,
        );
        return;
      }
      items.push(item);
    }

    setSaving(true);
    try {
      await saveSalary(employee.id, { baseSalary, items });
      onSaved(`Đã lưu cấu hình lương của ${employee.fullName}.`);
    } catch (err) {
      setError(payrollErrorText(err));
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="modal salary-modal"
      aria-labelledby="salary-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) closeDialog();
      }}
    >
      <form className="modal-card" onSubmit={handleSubmit} noValidate>
        <div className="modal-header">
          <h2 id="salary-title">
            Cấu hình lương: {employee.fullName} ({employee.employeeCode})
          </h2>
          <button type="button" className="icon-btn" aria-label="Đóng" onClick={closeDialog}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {loading && <p>Đang tải...</p>}

          {error && (
            <div className="alert-error" role="alert">
              {error}
            </div>
          )}

          {!loading && (
            <>
              <div className="field">
                <label htmlFor="salary-base">Lương cơ bản (đủ công, theo tháng)</label>
                <input
                  id="salary-base"
                  className="input"
                  inputMode="numeric"
                  placeholder="Ví dụ 15.000.000"
                  value={baseText}
                  onChange={(e) => setBaseText(formatMoneyInput(parseMoney(e.target.value)))}
                  disabled={saving}
                />
                <div className="field-hint">
                  Lương thực nhận theo tháng sẽ tính theo số ngày công, các khoản bên dưới được cộng,
                  trừ vào.
                </div>
              </div>

              <h3 className="salary-section-title">Phụ cấp và khấu trừ</h3>

              <div className="salary-rows">
                {rows.length === 0 && (
                  <div className="field-hint">Chưa có khoản nào. Bấm nút bên dưới để thêm.</div>
                )}

                {rows.map((row) => (
                  <div className="salary-row" key={row.key}>
                    <select
                      className="select"
                      aria-label="Loại khoản"
                      value={row.type}
                      onChange={(e) => updateRow(row.key, { type: e.target.value as ItemType })}
                      disabled={saving}
                    >
                      <option value="ALLOWANCE">{itemTypeLabels.ALLOWANCE}</option>
                      <option value="DEDUCTION">{itemTypeLabels.DEDUCTION}</option>
                    </select>

                    <input
                      className="input"
                      aria-label="Tên khoản"
                      placeholder="Tên khoản"
                      maxLength={100}
                      value={row.name}
                      onChange={(e) => updateRow(row.key, { name: e.target.value })}
                      disabled={saving}
                    />

                    <select
                      className="select"
                      aria-label="Cách tính"
                      value={row.kind}
                      onChange={(e) =>
                        updateRow(row.key, { kind: e.target.value as ItemKind, valueText: '' })
                      }
                      disabled={saving}
                    >
                      <option value="FIXED">Số tiền (₫)</option>
                      <option value="PERCENT">% lương cơ bản</option>
                    </select>

                    <input
                      className="input"
                      aria-label="Giá trị"
                      inputMode={row.kind === 'FIXED' ? 'numeric' : 'decimal'}
                      placeholder={row.kind === 'FIXED' ? 'Ví dụ 1.000.000' : 'Ví dụ 10,5'}
                      value={row.valueText}
                      onChange={(e) =>
                        updateRow(row.key, {
                          valueText:
                            row.kind === 'FIXED'
                              ? formatMoneyInput(parseMoney(e.target.value))
                              : e.target.value,
                        })
                      }
                      disabled={saving}
                    />

                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Xóa khoản này"
                      onClick={() => removeRow(row.key)}
                      disabled={saving}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
              </div>

              <div className="row-actions">
                <button
                  type="button"
                  className="btn-outline btn-small"
                  onClick={() => addRow('ALLOWANCE')}
                  disabled={saving || rows.length >= SALARY_LIMITS.maxItems}
                >
                  <Plus size={14} aria-hidden="true" /> Thêm phụ cấp
                </button>
                <button
                  type="button"
                  className="btn-outline btn-small"
                  onClick={() => addRow('DEDUCTION')}
                  disabled={saving || rows.length >= SALARY_LIMITS.maxItems}
                >
                  <Plus size={14} aria-hidden="true" /> Thêm khấu trừ
                </button>
              </div>

              <div className="salary-preview">
                <div>
                  <span>Tổng phụ cấp</span>
                  <span>{formatVnd(preview.allowances)}</span>
                </div>
                <div>
                  <span>Tổng khấu trừ</span>
                  <span>{formatVnd(preview.deductions)}</span>
                </div>
                <div>
                  <strong>Thực lĩnh nếu đủ công</strong>
                  <strong>{formatVnd(preview.net)}</strong>
                </div>
              </div>
            </>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-outline" onClick={closeDialog} disabled={saving}>
            Hủy
          </button>
          <button type="submit" className="btn-primary" disabled={saving || loading}>
            {saving ? 'Đang lưu...' : 'Lưu'}
          </button>
        </div>
      </form>
    </dialog>
  );
}