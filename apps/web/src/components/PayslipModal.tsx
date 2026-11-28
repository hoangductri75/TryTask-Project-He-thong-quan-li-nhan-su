import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import type { Payslip } from '../api/payroll';
import { formatMonth } from '../utils/payrollLabels';
import PayslipCard from './PayslipCard';
import './EmployeeFormModal.css';

type Props = {
  payslip: Payslip;
  month: string;
  onClose: () => void;
};

export default function PayslipModal({ payslip, month, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const closeDialog = () => dialogRef.current?.close();

  return (
    <dialog
      ref={dialogRef}
      className="modal modal--small"
      aria-labelledby="payslip-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) closeDialog();
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <h2 id="payslip-title">
            {formatMonth(month)}: {payslip.employeeName} ({payslip.employeeCode})
          </h2>
          <button type="button" className="icon-btn" aria-label="Đóng" onClick={closeDialog}>
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">
          <PayslipCard payslip={payslip} />
        </div>
        <div className="modal-footer">
          <button type="button" className="btn-outline" onClick={closeDialog}>
            Đóng
          </button>
        </div>
      </div>
    </dialog>
  );
}