import Fastify from 'fastify';

// Tạo một ứng dụng Fastify. logger: true để in nhật ký mỗi request ra terminal.
const app = Fastify({ logger: true });

// Tạo endpoint: khi ai đó gửi yêu cầu GET tới địa chỉ /health
// thì trả về một đối tượng JSON.
app.get('/health', async () => {
  return { status: 'ok', message: 'HRM API dang chay' };
});

// Hàm khởi động server, lắng nghe ở cổng (port) 3000.
const start = async () => {
  try {
    await app.listen({ port: 3000, host: '127.0.0.1' });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
};

start();