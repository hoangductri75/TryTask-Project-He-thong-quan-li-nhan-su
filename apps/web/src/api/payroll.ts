import { ApiError, apiDownload, apiFetch } from './http';

export type ItemType = 'ALLOWANCE' | 'DEDUCTION';
export type ItemKind = 'FIXED' | 'PERCENT';
export type PeriodStatus = 'DRAFT' | 'FINALIZED';

// FIXED: value là số tiền (đồng). PERCENT: value là "phần vạn" (1% = 100)
export type SalaryItem = { type: ItemType; name: string; kind: ItemKind; value: number };

// Cách tính công riêng của từng nhân viên
export type SalaryConfig = {
  workDaysPerMonth: number | null; // null: theo kỳ lương (mặc định: số ngày làm việc của tháng)
  hoursPerDay: number;
  workSaturday: boolean; // true: làm thêm thứ Bảy
  annualLeavePct: number; // % lương khi nghỉ phép năm
  sickLeavePct: number; // % lương khi nghỉ ốm
  attendanceBonus: number; // thưởng chuyên cần nếu đủ công, không nghỉ không lương
};

export const DEFAULT_SALARY_CONFIG: SalaryConfig = {
  workDaysPerMonth: null,
  hoursPerDay: 8,
  workSaturday: false,
  annualLeavePct: 100,
  sickLeavePct: 100,
  attendanceBonus: 0,
};

export type SalaryProfile = { baseSalary: number; items: SalaryItem[] } & SalaryConfig;
export type SalaryInput = { baseSalary: number; items: SalaryItem[] } & Partial<SalaryConfig>;

export type SalaryResponse = {
  employee: { id: string; fullName: string; employeeCode: string };
  profile: SalaryProfile | null;
};

export type PayslipItem = { type: ItemType; name: string; amount: number; manual?: boolean };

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
  manualPaidDays?: number | null;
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

export type PayEstimate = Omit<Payslip, 'id' | 'employeeId' | 'employeeCode' | 'employeeName'> & { month: string };

export type MyPayroll = {
  payslips: MyPayslip[];
  estimate: PayEstimate | null;
  config: ({ baseSalary: number } & SalaryConfig) | null;
};

// Mã PIN xem lương: mở khóa có hiệu lực ngắn, gửi kèm tiêu đề X-Pay-Token
let payToken: { token: string; expiresAt: number } | null = null;
export const hasPayToken = () => payToken !== null && payToken.expiresAt > Date.now();
export const clearPayToken = () => {
  payToken = null;
};
function savePayToken(r: { token: string; expiresAt: string }) {
  payToken = { token: r.token, expiresAt: new Date(r.expiresAt).getTime() };
}

export async function getPinStatus() {
  return apiFetch<{ hasPin: boolean; canResetWithPassword: boolean }>('/me/pay-pin');
}
export async function setPin(pin: string, currentPin?: string) {
  savePayToken(await apiFetch('/me/pay-pin', { method: 'POST', body: JSON.stringify({ pin, currentPin }) }));
}
export async function verifyPin(pin: string) {
  savePayToken(await apiFetch('/me/pay-pin/verify', { method: 'POST', body: JSON.stringify({ pin }) }));
}
export async function resetPin(password: string, pin: string) {
  savePayToken(await apiFetch('/me/pay-pin/reset', { method: 'POST', body: JSON.stringify({ password, pin }) }));
}

// Trả null nếu tài khoản chưa liên kết hồ sơ nhân viên. Lỗi 403 PIN_REQUIRED nghĩa là cần nhập lại PIN.
export async function getMyPayroll(signal?: AbortSignal): Promise<MyPayroll | null> {
  try {
    return await apiFetch<MyPayroll>('/payroll/me', {
      signal,
      headers: payToken ? { 'X-Pay-Token': payToken.token } : {},
    });
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

export type AdjustInput = {
  paidDays?: number | null;
  items: { type: ItemType; name: string; amount: number }[];
};

export async function adjustPayslip(id: string, input: AdjustInput) {
  return apiFetch<{ payslip: Payslip }>(`/payroll/payslips/${id}/adjust`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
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

// Dữ liệu bảng lương của một kỳ dạng bảng (để xuất Excel/PDF)
export function getPeriodExport(id: string) {
  return apiFetch<{ month: string; headers: string[]; rows: (string | number)[][] }>(
    `/payroll/periods/${id}/export?format=json`,
  );
}
