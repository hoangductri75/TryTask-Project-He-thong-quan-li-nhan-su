import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import { createLeave } from '../api/leave';
import type { LeaveType } from '../api/leave';
import { countWeekdays, leaveErrorText, leaveTypeLabels } from '../utils/leaveLabels';
import './EmployeeFormModal.css';

type Props = {
  remaining: number; // số ngày phép năm còn lại
  onClose: () => void;
  onSaved: (message: string) => void;
};

export default function LeaveRequestModal({ remaining, onClose, onSaved }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [type, setType] = useState<LeaveType>('ANNUAL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Mở hộp thoại ở chế độ "modal": trình duyệt tự khóa phần phía sau và xử lý phím Esc
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const closeDialog = () => dialogRef.current?.close();

  const estimated =
    startDate !== '' && endDate !== '' && endDate >= startDate
      ? countWeekdays(startDate, endDate)
      : null;

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (startDate === '' || endDate === '') {
      setError('Vui lòng chọn ngày bắt đầu và ngày kết thúc.');
      return;
    }
    if (endDate < startDate) {
      setError('Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.');
      return;
    }
    if (estimated === 0) {
      setError('Khoảng thời gian này không có ngày làm việc (thứ Hai đến thứ Sáu).');
      return;
    }
    if (type === 'ANNUAL' && estimated !== null && estimated > remaining) {
      setError(`Bạn chỉ còn ${remaining} ngày phép năm.`);
      return;
    }

    setSaving(true);
    try {
      await createLeave({
        type,
        startDate,
        endDate,
        reason: reason.trim() === '' ? null : reason.trim(),
      });
      onSaved('Đã gửi yêu cầu nghỉ phép.');
    } catch (err) {
      setError(leaveErrorText(err));
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="modal modal--small"
      aria-labelledby="leave-form-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) closeDialog();
      }}
    >
      <form className="modal-card" onSubmit={handleSubmit} noValidate>
        <div className="modal-header">
          <h2 id="leave-form-title">Tạo yêu cầu nghỉ</h2>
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
            <label htmlFor="leave-type">Loại nghỉ</label>
            <select
              id="leave-type"
              className="select"
              value={type}
              onChange={(e) => setType(e.target.value as LeaveType)}
              disabled={saving}
            >
              {(Object.keys(leaveTypeLabels) as LeaveType[]).map((t) => (
                <option key={t} value={t}>
                  {leaveTypeLabels[t]}
                </option>
              ))}
            </select>
          </div>

          <div className="form-grid">
            <div className="field">
              <label htmlFor="leave-start">
                Từ ngày <span className="req">*</span>
              </label>
              <input
                id="leave-start"
                className="input"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                disabled={saving}
              />
            </div>

            <div className="field">
              <label htmlFor="leave-end">
                Đến ngày <span className="req">*</span>
              </label>
              <input
                id="leave-end"
                className="input"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                disabled={saving}
              />
            </div>
          </div>

          {estimated !== null && (
            <p className="field-hint" style={{ marginTop: -4, marginBottom: 16 }}>
              Ước tính {estimated} ngày làm việc (không tính thứ Bảy và Chủ nhật).
              {type === 'ANNUAL' && ` Phép năm còn lại: ${remaining} ngày.`}
            </p>
          )}

          <div className="field">
            <label htmlFor="leave-reason">Lý do</label>
            <textarea
              id="leave-reason"
              value={reason}
              maxLength={500}
              onChange={(e) => setReason(e.target.value)}
              disabled={saving}
            />
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-outline" onClick={closeDialog} disabled={saving}>
            Hủy
          </button>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Đang gửi...' : 'Gửi yêu cầu'}
          </button>
        </div>
      </form>
    </dialog>
  );
}