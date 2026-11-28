import type { FastifyReply } from 'fastify';
import '@fastify/cookie';
import { env } from '../../config/env.js';
import { REFRESH_TOKEN_TTL_DAYS } from './refresh-token.js';

export const REFRESH_COOKIE = 'refresh_token';

// Gửi refresh token cho trình duyệt dưới dạng cookie an toàn
export function setRefreshCookie(reply: FastifyReply, token: string) {
  reply.setCookie(REFRESH_COOKIE, token, {
    httpOnly: true, // JavaScript trong trang KHÔNG đọc được cookie này
    secure: env.NODE_ENV === 'production', // khi chạy thật: chỉ gửi qua HTTPS
    sameSite: 'strict', // không gửi kèm khi request đến từ trang web khác
    path: '/auth', // chỉ gửi tới các địa chỉ /auth/...
    maxAge: REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60, // tính bằng giây
  });
}