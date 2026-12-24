// Bảng giá theo quy mô (đồng / tháng). Sửa số ở đây khi muốn đổi giá.
export const TIERS = [
  { maxEmployees: 50, pricePerMonth: 500_000 },
  { maxEmployees: 100, pricePerMonth: 1_000_000 },
  { maxEmployees: 200, pricePerMonth: 2_500_000 },
  { maxEmployees: 300, pricePerMonth: 4_000_000 },
  { maxEmployees: 600, pricePerMonth: 8_000_000 },
  { maxEmployees: 1000, pricePerMonth: 15_000_000 },
] as const;

// 3 tháng: 0%, 6 tháng: 5%, 9 tháng: 6%, sau đó mỗi chu kỳ 3 tháng thêm 1%
export function discountPercent(months: number): number {
  const cycles = Math.round(months / 3);
  if (cycles <= 1) return 0;
  if (cycles === 2) return 5;
  return Math.min(cycles + 3, 30); // tối đa 30%
}

// Chu kỳ 3 tháng, từ 3 tháng đến 10 năm
export function isValidMonths(months: number): boolean {
  return Number.isInteger(months) && months >= 3 && months <= 120 && months % 3 === 0;
}

export function findTier(maxEmployees: number) {
  return TIERS.find((t) => t.maxEmployees === maxEmployees) ?? null;
}

export function quote(maxEmployees: number, months: number) {
  const tier = findTier(maxEmployees);
  if (!tier || !isValidMonths(months)) return null;
  const percent = discountPercent(months);
  const amount = Math.round((tier.pricePerMonth * months * (100 - percent)) / 100);
  return { pricePerMonth: tier.pricePerMonth, months, percent, amount };
}

export function addMonths(base: Date, months: number): Date {
  const d = new Date(base);
  d.setMonth(d.getMonth() + months);
  return d;
}