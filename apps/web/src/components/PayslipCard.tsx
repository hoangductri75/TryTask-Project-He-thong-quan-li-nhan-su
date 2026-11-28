import type { Payslip } from '../api/payroll';
import { formatVnd } from '../utils/money';
import { itemTypeLabels } from '../utils/payrollLabels';
import './PayslipCard.css';

type Props = { payslip: Payslip };

export default function PayslipCard({ payslip }: Props) {
  const allowances = payslip.items.filter((i) => i.type === 'ALLOWANCE');
  const deductions = payslip.items.filter((i) => i.type === 'DEDUCTION');

  return (
    <div className="payslip">
      <div className="payslip-row">
        <span>Lương cơ bản (đủ công)</span>
        <span>{formatVnd(payslip.baseSalary)}</span>
      </div>
      <div className="payslip-row">
        <span>Ngày công tính lương</span>
        <span>
          {payslip.paidDays} / {payslip.standardDays} ngày
        </span>
      </div>
      {payslip.unpaidLeaveDays > 0 && (
        <div className="payslip-row">
          <span>Nghỉ không lương</span>
          <span>{payslip.unpaidLeaveDays} ngày</span>
        </div>
      )}
      <div className="payslip-row payslip-total">
        <span>Lương theo ngày công</span>
        <span>{formatVnd(payslip.earnedBase)}</span>
      </div>

      {allowances.length > 0 && (
        <>
          <div className="payslip-section">{itemTypeLabels.ALLOWANCE}</div>
          {allowances.map((item, index) => (
            <div className="payslip-row" key={`a-${index}`}>
              <span>{item.name}</span>
              <span>+ {formatVnd(item.amount)}</span>
            </div>
          ))}
        </>
      )}

      <div className="payslip-row payslip-total">
        <span>Tổng thu nhập</span>
        <span>{formatVnd(payslip.grossPay)}</span>
      </div>

      {deductions.length > 0 && (
        <>
          <div className="payslip-section">{itemTypeLabels.DEDUCTION}</div>
          {deductions.map((item, index) => (
            <div className="payslip-row" key={`d-${index}`}>
              <span>{item.name}</span>
              <span>- {formatVnd(item.amount)}</span>
            </div>
          ))}
        </>
      )}

      <div className="payslip-row payslip-net">
        <span>Thực lĩnh</span>
        <span>{formatVnd(payslip.netPay)}</span>
      </div>
    </div>
  );
}