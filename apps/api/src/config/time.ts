// Múi giờ của công ty: mọi "ngày làm việc" đều tính theo giờ này, bất kể máy chủ đặt ở đâu
export const COMPANY_TIMEZONE = 'Asia/Ho_Chi_Minh';

// Ngày (dạng YYYY-MM-DD) của một thời điểm, tính theo giờ công ty
export function companyDateString(at: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: COMPANY_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}

// '2026-11-28' -> Date lúc 00:00 UTC, dùng cho các cột kiểu ngày (không có giờ) trong database
export function toDateOnlyUtc(dateString: string): Date {
  return new Date(`${dateString}T00:00:00.000Z`);
}