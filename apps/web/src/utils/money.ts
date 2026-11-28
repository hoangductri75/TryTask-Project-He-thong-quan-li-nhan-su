// 15000000 -> '15.000.000 ₫'
export function formatVnd(amount: number): string {
  return `${amount.toLocaleString('vi-VN')} ₫`;
}

// Lấy số nguyên từ ô nhập: bỏ mọi ký tự không phải chữ số ('15.000.000' -> 15000000)
export function parseMoney(text: string): number {
  const digits = text.replace(/\D/g, '');
  return digits === '' ? 0 : Number(digits);
}

// Hiển thị số trong ô nhập có dấu chấm ngăn cách hàng nghìn (0 thì để trống)
export function formatMoneyInput(value: number): string {
  return value === 0 ? '' : value.toLocaleString('vi-VN');
}