import { createHash, randomBytes } from 'node:crypto';
import { prisma } from '../../lib/prisma.js';

export const REFRESH_TOKEN_TTL_DAYS = 7;

// Nếu một token ĐÃ bị thu hồi mà bị mang ra dùng sau quá khoảng này, ta coi là nghi bị đánh cắp.
// (Khoảng ngắn dành cho trường hợp bình thường: hai request gửi gần như cùng lúc.)
const REUSE_GRACE_MS = 10_000;

// Hash SHA-256: đủ cho chuỗi ngẫu nhiên rất dài (khác mật khẩu do con người đặt, nên không cần argon2)
function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

// Tạo refresh token mới: lưu BẢN HASH vào database, trả về token THẬT (chỉ để gửi cho trình duyệt)
export async function issueRefreshToken(userId: string): Promise<string> {
  const token = randomBytes(48).toString('base64url');
  await prisma.refreshToken.create({
    data: {
      tokenHash: hashToken(token),
      userId,
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000),
    },
  });
  return token;
}

type RotateResult = { userId: string; newToken: string } | null;

// Đổi token cũ lấy token mới (xoay vòng). Trả null nếu token không hợp lệ.
export async function rotateRefreshToken(token: string): Promise<RotateResult> {
  const record = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(token) },
  });
  if (!record) return null;

  // Token đã bị thu hồi mà vẫn có người dùng lại
  if (record.revokedAt) {
    const msSinceRevoked = Date.now() - record.revokedAt.getTime();
    if (msSinceRevoked > REUSE_GRACE_MS) {
      // Nghi bị đánh cắp: thu hồi TOÀN BỘ phiên của người này, bắt đăng nhập lại
      await prisma.refreshToken.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return null;
  }

  if (record.expiresAt <= new Date()) return null;

  // Thu hồi token cũ. Điều kiện revokedAt: null đảm bảo nếu hai request cùng lúc thì chỉ một cái thắng.
  const claimed = await prisma.refreshToken.updateMany({
    where: { id: record.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (claimed.count !== 1) return null;

  const newToken = await issueRefreshToken(record.userId);
  return { userId: record.userId, newToken };
}

// Thu hồi một token (dùng khi đăng xuất)
export async function revokeRefreshToken(token: string): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { tokenHash: hashToken(token), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}