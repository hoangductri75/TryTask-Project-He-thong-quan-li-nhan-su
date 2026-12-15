import { prisma } from '../../lib/prisma.js';

// Nhật ký thao tác chỉ giữ một khoảng thời gian rồi tự dọn, không có thao tác xóa tay.
// Đổi số tháng bằng biến môi trường AUDIT_RETENTION_MONTHS (mặc định 12).
const MONTHS = Math.max(3, Number(process.env.AUDIT_RETENTION_MONTHS) || 12);

async function runOnce(): Promise<void> {
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - MONTHS);
  try {
    const res = await prisma.auditLog.deleteMany({ where: { createdAt: { lt: cutoff } } });
    if (res.count > 0) console.log(`Da don ${res.count} dong nhat ky cu hon ${MONTHS} thang`);
  } catch (err) {
    console.error('Loi don nhat ky cu:', err instanceof Error ? err.message : err);
  }
}

export function startAuditRetention(): void {
  const first = setTimeout(() => void runOnce(), 60_000);
  const loop = setInterval(() => void runOnce(), 24 * 60 * 60 * 1000);
  first.unref();
  loop.unref();
}
