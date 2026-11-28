import { ApiError, apiDownload, apiFetch } from './http';

export type ItemType = 'ALLOWANCE' | 'DEDUCTION';
export type ItemKind = 'FIXED' | 'PERCENT';
export type PeriodStatus = 'DRAFT' | 'FINALIZED';

// FIXED: value là số tiền (đồng). PERCENT: value là "phần vạn" (1% = 100)
export type SalaryItem = { type: ItemType; name: string; kind: ItemKind; value: number };

export type SalaryProfile = { baseSalary: number; items: SalaryItem[] };
export type SalaryInput = { baseSalary: number; items: SalaryItem[] };

export type SalaryResponse = {
  employee: { id: string; fullName: string; employeeCode: string };
  profile: SalaryProfile | null;
};

export type PayslipItem = { type: ItemType; name: string; amount: number };

export type Payslip = {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  baseSalary: number;
  standardDays: number;
  paidDays: number;
  unpaidLeaveDays: number;
  earnedBase: number;
  allowancesTotal: number;
  deductionsTotal: number;
  grossPay: number;
  netPay: number;
  items: PayslipItem[];
};

export type MyPayslip = Payslip & { month: string };

export type PeriodSummary = {
  id: string;
  month: string; // YYYY-MM
  standardDays: number;
  status: PeriodStatus;
  generatedAt: string | null;
  finalizedAt: string | null;
  payslipCount: number;
};

export type PeriodDetail = {
  period: Omit<PeriodSummary, 'payslipCount'>;
  payslips: Payslip[];
  summary: { employees: number; totalGross: number; totalNet: number };
};

export function getSalary(employeeId: string) {
  return apiFetch<SalaryResponse>(`/payroll/salary/${employeeId}`);
}

export function saveSalary(employeeId: string, input: SalaryInput) {
  return apiFetch<SalaryResponse>(`/payroll/salary/${employeeId}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export async function listPeriods(signal?: AbortSignal): Promise<PeriodSummary[]> {
  const data = await apiFetch<{ periods: PeriodSummary[] }>('/payroll/periods', { signal });
  return data.periods;
}

export function createPeriod(month: string, standardDays?: number) {
  return apiFetch<{ period: { id: string; month: string } }>('/payroll/periods', {
    method: 'POST',
    body: JSON.stringify(standardDays === undefined ? { month } : { month, standardDays }),
  });
}

export function updatePeriodDays(id: string, standardDays: number) {
  return apiFetch<void>(`/payroll/periods/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ standardDays }),
  });
}

export function generatePeriod(id: string) {
  return apiFetch<{ generated: number }>(`/payroll/periods/${id}/generate`, { method: 'POST' });
}

export function finalizePeriod(id: string) {
  return apiFetch<void>(`/payroll/periods/${id}/finalize`, { method: 'POST' });
}

export function getPeriod(id: string, signal?: AbortSignal) {
  return apiFetch<PeriodDetail>(`/payroll/periods/${id}`, { signal });
}

// Trả null nếu tài khoản chưa liên kết hồ sơ nhân viên
export async function getMyPayslips(signal?: AbortSignal): Promise<MyPayslip[] | null> {
  try {
    const data = await apiFetch<{ payslips: MyPayslip[] }>('/payroll/me', { signal });
    return data.payslips;
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

// Tải file bảng lương CSV về máy
export async function downloadPeriodCsv(id: string, month: string): Promise<void> {
  const blob = await apiDownload(`/payroll/periods/${id}/export`);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `bang-luong-${month}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}