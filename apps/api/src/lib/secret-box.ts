import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { env } from '../config/env.js';

// Mã hóa AES-256-GCM cho dữ liệu nhạy cảm (ví dụ số CCCD). Khóa suy ra từ JWT_SECRET.
const KEY = createHash('sha256').update(`secret-box:${env.JWT_SECRET}`).digest();

export function encryptText(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', KEY, iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), enc].map((b) => b.toString('base64')).join('.');
}

export function decryptText(stored: string): string | null {
  try {
    const [iv, tag, enc] = stored.split('.').map((p) => Buffer.from(p, 'base64'));
    if (!iv || !tag || !enc) return null;
    const decipher = createDecipheriv('aes-256-gcm', KEY, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

// Che số: chỉ lộ 3 số cuối
export function maskNationalId(last3: string | null | undefined): string | null {
  return last3 ? `*********${last3}` : null;
}
