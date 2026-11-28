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

export function isWeekday(date: Date): boolean {
  const day = date.getUTCDay(); // 0 = Chủ nhật, 6 = thứ Bảy
  return day !== 0 && day !== 6;
}

// Các ngày thứ Hai đến thứ Sáu từ from đến to (tính cả hai đầu), dạng YYYY-MM-DD
export function weekdaysBetween(from: Date, to: Date): string[] {
  const days: string[] = [];
  for (let t = from.getTime(); t <= to.getTime(); t += DAY_MS) {
    const date = new Date(t);
    if (isWeekday(date)) days.push(date.toISOString().slice(0, 10));
  }
  return days;
}

// '2026-11' -> ngày đầu tháng và ngày đầu tháng sau (end không tính)
export function monthRange(month: string): { start: Date; end: Date } {
  const [year, monthNumber] = month.split('-').map(Number);
  return {
    start: new Date(Date.UTC(year, monthNumber - 1, 1)),
    end: new Date(Date.UTC(year, monthNumber, 1)),
  };
}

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
) {
  const { lines, allowancesTotal, deductionsTotal } = computeLines(baseSalary, items);
  const earnedBase = Math.round((baseSalary * paidDays) / standardDays);
  const grossPay = earnedBase + allowancesTotal;
  const netPay = Math.max(0, grossPay - deductionsTotal);
  return { lines, earnedBase, allowancesTotal, deductionsTotal, grossPay, netPay };
}