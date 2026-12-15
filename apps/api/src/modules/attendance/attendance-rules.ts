import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { UPLOAD_ROOT } from '../billing/support-files.js';

export const PHOTO_DIR = path.join(UPLOAD_ROOT, 'attendance');
export const MAX_ACCURACY_M = 200; // GPS kém hơn mức này thì không tin
const DAY_MS = 24 * 60 * 60 * 1000;

export const MSG = {
  needPhoto: 'Can chup anh de cham cong',
  needLocation: 'Can bat vi tri de cham cong',
  weakGps: 'Tin hieu GPS qua yeu, hay ra cho thoang va thu lai',
  outOfRange: 'Ban dang o ngoai khu vuc van phong',
  badPhoto: 'Anh cham cong khong hop le',
} as const;

// Dữ liệu minh chứng gửi kèm khi vào/ra ca
export const proofSchema = z
  .object({
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
    accuracy: z.number().min(0).max(100000).optional(),
    photo: z
      .string()
      .max(900_000)
      .regex(/^data:image\/jpeg;base64,/)
      .optional(),
  })
  .optional();
export type Proof = z.infer<typeof proofSchema>;

export async function loadSettings(orgId: string) {
  const s = await prisma.attendanceSetting.findUnique({ where: { orgId } });
  return {
    requireLocation: s?.requireLocation ?? false,
    requirePhoto: s?.requirePhoto ?? false,
    allowWfh: s?.allowWfh ?? false,
  };
}

// Khoảng cách giữa hai tọa độ (mét), công thức haversine
export function distanceM(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export type ProofResult =
  | { ok: true; lat: number | null; lng: number | null; accuracy: number | null; place: string | null; photo: Buffer | null }
  | { ok: false; message: string };

// Kiểm tra theo cài đặt của tổ chức: bắt buộc ảnh / bắt buộc đang ở gần một văn phòng
export async function evaluateProof(orgId: string, proof: Proof): Promise<ProofResult> {
  const settings = await loadSettings(orgId);
  const lat = proof?.lat ?? null;
  const lng = proof?.lng ?? null;
  const accuracy = proof?.accuracy ?? null;

  let photo: Buffer | null = null;
  if (proof?.photo) {
    photo = Buffer.from(proof.photo.slice('data:image/jpeg;base64,'.length), 'base64');
    // JPEG thật phải bắt đầu bằng FF D8 FF
    if (photo.length < 1000 || photo[0] !== 0xff || photo[1] !== 0xd8 || photo[2] !== 0xff) {
      return { ok: false, message: MSG.badPhoto };
    }
  }
  if (settings.requirePhoto && !photo) return { ok: false, message: MSG.needPhoto };

  let place: string | null = null;
  if (settings.requireLocation) {
    const offices = await prisma.officeLocation.findMany({ where: { orgId } });
    if (offices.length > 0) {
      if (lat === null || lng === null) return { ok: false, message: MSG.needLocation };
      if (accuracy !== null && accuracy > MAX_ACCURACY_M) return { ok: false, message: MSG.weakGps };
      let best: { name: string; d: number; radius: number } | null = null;
      for (const o of offices) {
        const d = distanceM(lat, lng, o.latitude, o.longitude);
        if (!best || d < best.d) best = { name: o.name, d, radius: o.radiusM };
      }
      if (!best || best.d > best.radius) return { ok: false, message: MSG.outOfRange };
      place = best.name;
    }
  } else if (lat !== null && lng !== null) {
    // Không bắt buộc vị trí nhưng có gửi lên thì vẫn ghi tên văn phòng gần nhất nếu trong bán kính
    const offices = await prisma.officeLocation.findMany({ where: { orgId } });
    for (const o of offices) {
      if (distanceM(lat, lng, o.latitude, o.longitude) <= o.radiusM) {
        place = o.name;
        break;
      }
    }
  }

  return { ok: true, lat, lng, accuracy, place, photo };
}

// Lưu ảnh chấm công (không tính vào việc chặn chấm công khi đầy dung lượng, nhưng có tính vào mức đã dùng)
export async function savePhoto(orgId: string, recordId: string, kind: 'IN' | 'OUT', buffer: Buffer) {
  await mkdir(PHOTO_DIR, { recursive: true });
  const stored = `${randomUUID()}.jpg`;
  await writeFile(path.join(PHOTO_DIR, stored), buffer, { mode: 0o600 });
  await prisma.attendancePhoto.create({
    data: { recordId, orgId, kind, filePath: stored, fileSize: buffer.length },
  });
}

// ===== Làm việc tại nhà đã duyệt =====
const dayString = (d: Date) => d.toISOString().slice(0, 10);

// Danh sách ngày làm tại nhà đã duyệt của các nhân viên trong khoảng [start, end)
export async function approvedWfhDays(employeeIds: string[], start: Date, end: Date) {
  if (employeeIds.length === 0) return [] as { employeeId: string; workDate: Date }[];
  const rows = await prisma.wfhRequest.findMany({
    where: { employeeId: { in: employeeIds }, status: 'APPROVED', startDate: { lt: end }, endDate: { gte: start } },
    select: { employeeId: true, startDate: true, endDate: true },
  });
  const out: { employeeId: string; workDate: Date }[] = [];
  for (const r of rows) {
    const from = r.startDate.getTime() > start.getTime() ? r.startDate.getTime() : start.getTime();
    const to = Math.min(r.endDate.getTime(), end.getTime() - DAY_MS);
    for (let t = from; t <= to; t += DAY_MS) out.push({ employeeId: r.employeeId, workDate: new Date(t) });
  }
  return out;
}

export async function isWfhOn(employeeId: string, date: Date): Promise<boolean> {
  const n = await prisma.wfhRequest.count({
    where: { employeeId, status: 'APPROVED', startDate: { lte: date }, endDate: { gte: date } },
  });
  return n > 0;
}

export { dayString };
