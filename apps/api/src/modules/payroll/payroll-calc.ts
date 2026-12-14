const DAY_MS = 24 * 60 * 60 * 1000;

export type ItemType = 'ALLOWANCE' | 'DEDUCTION';
export type ItemKind = 'FIXED' | 'PERCENT';
export type SalaryItemInput = { type: ItemType; name: string; kind: ItemKind; value: number };

// Giới hạn để mọi số tiền luôn nằm trong kiểu Int của database (tối đa khoảng 2,1 tỷ)
export const LIMITS = {
  maxBase: 500_000_000,
  maxFixed: 100_000_000,
  maxPercent: 5000, // 50% (đơn vị phần vạn: 100 = 1%)
  maxItems: 10,
  maxTotal: 1_500_000_000,
} as const;

// Ngày làm việc mặc định: thứ Hai đến thứ Sáu.
// workSaturday = true: người làm thêm thứ Bảy (thứ Hai đến thứ Bảy, nghỉ Chủ nhật).
export function isWeekday(date: Date, workSaturday = false): boolean {
  const day = date.getUTCDay(); // 0 = Chủ nhật, 6 = thứ Bảy
  if (day === 0) return false;
  if (day === 6) return workSaturday;
  return true;
}

// Các ngày làm việc từ from đến to (tính cả hai đầu), dạng YYYY-MM-DD
export function weekdaysBetween(from: Date, to: Date, workSaturday = false): string[] {
  const days: string[] = [];
  for (let t = from.getTime(); t <= to.getTime(); t += DAY_MS) {
    const date = new Date(t);
    if (isWeekday(date, workSaturday)) days.push(date.toISOString().slice(0, 10));
  }
  return days;
}


export const round2 = (n: number) => Math.round(n * 100) / 100;

// Công của một người trong tháng: mỗi ngày làm việc được tính tối đa một lần,
// ngày đi làm tính 1 công, ngày nghỉ phép tính theo tỷ lệ hưởng lương của loại nghỉ.
export function paidDaysOf(input: {
  attendance: Date[];
  leaves: { type: 'ANNUAL' | 'SICK' | 'UNPAID'; startDate: Date; endDate: Date }[];
  start: Date;
  lastDay: Date;
  workSaturday: boolean;
  annualPct: number;
  sickPct: number;
}) {
  const fraction = new Map<string, number>();
  const unpaid = new Set<string>();
  for (const a of input.attendance) {
    for (const d of weekdaysBetween(a, a, input.workSaturday)) fraction.set(d, 1);
  }
  for (const leave of input.leaves) {
    const from = leave.startDate.getTime() > input.start.getTime() ? leave.startDate : input.start;
    const to = leave.endDate.getTime() < input.lastDay.getTime() ? leave.endDate : input.lastDay;
    const days = weekdaysBetween(from, to, input.workSaturday);
    if (leave.type === 'UNPAID') {
      for (const d of days) unpaid.add(d);
      continue;
    }
    const pct = (leave.type === 'ANNUAL' ? input.annualPct : input.sickPct) / 100;
    for (const d of days) fraction.set(d, Math.max(fraction.get(d) ?? 0, pct));
  }
  let total = 0;
  for (const f of fraction.values()) total += f;
  return { paidDays: round2(total), unpaidLeaveDays: unpaid.size };
}

// '2026-11' -> ngày đầu tháng và ngày đầu tháng sau (end không tính)
export function monthRange(month: string): { start: Date; end: Date } {
  const [year, monthNumber] = month.split('-').map(Number);
  return {
    start: new Date(Date.UTC(year, monthNumber - 1, 1)),
    end: new Date(Date.UTC(year, monthNumber, 1)),
  };
}


// Số ngày làm việc (thứ Hai đến thứ Sáu) của một tháng: công chuẩn mặc định của kỳ lương
export function weekdaysInMonth(month: string): number {
  const { start, end } = monthRange(month);
  return weekdaysBetween(start, new Date(end.getTime() - DAY_MS)).length;
}

export function itemAmount(baseSalary: number, item: SalaryItemInput): number {
  return item.kind === 'FIXED' ? item.value : Math.round((baseSalary * item.value) / 10000);
}

export function computeLines(baseSalary: number, items: SalaryItemInput[]) {
  const lines = items.map((item) => ({
    type: item.type,
    name: item.name,
    amount: itemAmount(baseSalary, item),
  }));
  const allowancesTotal = lines
    .filter((l) => l.type === 'ALLOWANCE')
    .reduce((sum, l) => sum + l.amount, 0);
  const deductionsTotal = lines
    .filter((l) => l.type === 'DEDUCTION')
    .reduce((sum, l) => sum + l.amount, 0);
  return { lines, allowancesTotal, deductionsTotal };
}

// Tính một phiếu lương
export function computePayslip(
  baseSalary: number,
  items: SalaryItemInput[],
  standardDays: number,
  paidDays: number,
  extraLines: { type: ItemType; name: string; amount: number }[] = [],
) {
  const computed = computeLines(baseSalary, items);
  const lines = [...computed.lines, ...extraLines];
  const allowancesTotal = lines.filter((l) => l.type === 'ALLOWANCE').reduce((s, l) => s + l.amount, 0);
  const deductionsTotal = lines.filter((l) => l.type === 'DEDUCTION').reduce((s, l) => s + l.amount, 0);
  const earnedBase = Math.round((baseSalary * paidDays) / standardDays);
  const grossPay = earnedBase + allowancesTotal;
  const netPay = Math.max(0, grossPay - deductionsTotal);
  return { lines, earnedBase, allowancesTotal, deductionsTotal, grossPay, netPay };
}