import { rm } from 'node:fs/promises';
import path from 'node:path';
import { prisma } from '../../lib/prisma.js';
import { PHOTO_DIR } from './attendance-rules.js';

// Ảnh chấm công chỉ giữ 1 tháng rồi tự xóa (bản ghi giờ chấm công vẫn còn)
const KEEP_DAYS = Math.max(7, Number(process.env.ATTENDANCE_PHOTO_KEEP_DAYS) || 30);

async function runOnce(): Promise<void> {
  const cutoff = new Date(Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000);
  try {
    for (;;) {
      const old = await prisma.attendancePhoto.findMany({
        where: { createdAt: { lt: cutoff } },
        take: 500,
        select: { id: true, filePath: true },
      });
      if (old.length === 0) break;
      for (const p of old) await rm(path.join(PHOTO_DIR, path.basename(p.filePath)), { force: true }).catch(() => undefined);
      await prisma.attendancePhoto.deleteMany({ where: { id: { in: old.map((p) => p.id) } } });
      if (old.length < 500) break;
    }
  } catch (err) {
    console.error('Loi don anh cham cong cu:', err instanceof Error ? err.message : err);
  }
}

export function startPhotoRetention(): void {
  const first = setTimeout(() => void runOnce(), 90_000);
  const loop = setInterval(() => void runOnce(), 24 * 60 * 60 * 1000);
  first.unref();
  loop.unref();
}
