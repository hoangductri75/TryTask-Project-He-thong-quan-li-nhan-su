export function planLabel(plan: string): string {
  switch (plan) {
    case 'FREE':
      return 'Miễn phí';
    case 'TRIAL':
      return 'Dùng thử';
    case 'PAID':
      return 'Đã thanh toán';
    case 'EXPIRED':
      return 'Hết hạn';
    default:
      return plan;
  }
}

export function money(n: number): string {
  return `${n.toLocaleString('vi-VN')} đ`;
}

export function dateVN(value: string | null): string {
  return value ? new Date(value).toLocaleDateString('vi-VN') : '—';
}