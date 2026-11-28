import Fastify from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import jwt from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import { env } from './config/env.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { registerRoutes } from './modules/auth/register.routes.js';
import { googleRoutes } from './modules/auth/google.routes.js';
import { userRoutes } from './modules/users/users.routes.js';
import { departmentRoutes } from './modules/departments/departments.routes.js';
import { positionRoutes } from './modules/positions/positions.routes.js';
import { employeeRoutes } from './modules/employees/employees.routes.js';
import { employeeAccountRoutes } from './modules/employees/employee-accounts.routes.js';
import { meRoutes } from './modules/me/me.routes.js';
import { attendanceRoutes } from './modules/attendance/attendance.routes.js';
import { leaveRoutes } from './modules/leave/leave.routes.js';
import { dashboardRoutes } from './modules/dashboard/dashboard.routes.js';
import { auditRoutes } from './modules/audit/audit.routes.js';
import { orgRoutes } from './modules/org/org.routes.js';
import { taskRoutes } from './modules/tasks/tasks.routes.js';
import { notificationRoutes } from './modules/notifications/notifications.routes.js';
import { salaryRoutes } from './modules/payroll/salary.routes.js';
import { payrollRoutes } from './modules/payroll/payroll.routes.js';

const app = Fastify({ logger: true });

// CORS: chỉ cho phép trang web ở địa chỉ này gọi vào API.
// credentials: true để trình duyệt được phép gửi/nhận cookie.
await app.register(cors, {
  origin: 'http://localhost:5173',
  credentials: true,
  methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
});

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
await app.register(registerRoutes);
await app.register(googleRoutes);
await app.register(userRoutes);
await app.register(departmentRoutes);
await app.register(positionRoutes);
await app.register(employeeRoutes);
await app.register(employeeAccountRoutes);
await app.register(meRoutes);
await app.register(attendanceRoutes);
await app.register(leaveRoutes);
await app.register(dashboardRoutes);
await app.register(auditRoutes);
await app.register(orgRoutes);
await app.register(taskRoutes);
await app.register(notificationRoutes);
await app.register(salaryRoutes);
await app.register(payrollRoutes);

const start = async () => {
  try {
    await app.listen({ port: 3000, host: '127.0.0.1' });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
};

start();