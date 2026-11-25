import Fastify from 'fastify';
import cors from '@fastify/cors';

const app = Fastify({ logger: true });

// CORS: chỉ cho phép trang web ở địa chỉ này gọi vào API.
await app.register(cors, {
  origin: 'http://localhost:5173',
});

app.get('/health', async () => {
  return { status: 'ok', message: 'HRM API dang chay' };
});

const start = async () => {
  try {
    await app.listen({ port: 3000, host: '127.0.0.1' });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
};

start();