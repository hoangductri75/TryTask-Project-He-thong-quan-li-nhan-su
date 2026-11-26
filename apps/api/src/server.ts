import Fastify from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import jwt from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import { env } from './config/env.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { userRoutes } from './modules/users/users.routes.js';

const app = Fastify({ logger: true });

// CORS: chỉ cho phép trang web ở địa chỉ này gọi vào API.
// credentials: true để trình duyệt được phép gửi/nhận cookie.
await app.register(cors, {
  origin: 'http://localhost:5173',
  credentials: true,
});

// Cho phép đọc/ghi cookie
await app.register(cookie);

// Giới hạn request; global: false nghĩa là chỉ áp dụng cho route nào bật nó
await app.register(rateLimit, { global: false });

// JWT: khóa bí mật lấy từ .env; token sống 15 phút
await app.register(jwt, {
  secret: env.JWT_SECRET,
  sign: { expiresIn: '15m' },
});

app.get('/health', async () => {
  return { status: 'ok', message: 'HRM API dang chay' };
});

await app.register(authRoutes);
await app.register(userRoutes);

const start = async () => {
  try {
    await app.listen({ port: 3000, host: '127.0.0.1' });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
};

start();