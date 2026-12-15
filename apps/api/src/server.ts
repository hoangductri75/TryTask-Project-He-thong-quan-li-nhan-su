import Fastify from 'fastify';
import type { FastifyError } from 'fastify';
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
import { attendanceAdminRoutes } from './modules/attendance/attendance-admin.routes.js';
import { startPhotoRetention } from './modules/attendance/photo-retention.js';
import { leaveRoutes } from './modules/leave/leave.routes.js';
import { dashboardRoutes } from './modules/dashboard/dashboard.routes.js';
import { auditRoutes } from './modules/audit/audit.routes.js';
import { auditPinRoutes } from './modules/audit/audit-pin.routes.js';
import { orgRoutes } from './modules/org/org.routes.js';
import { taskRoutes } from './modules/tasks/tasks.routes.js';
import { notificationRoutes } from './modules/notifications/notifications.routes.js';
import { salaryRoutes } from './modules/payroll/salary.routes.js';
import { payrollRoutes } from './modules/payroll/payroll.routes.js';
import { payPinRoutes } from './modules/payroll/pay-pin.routes.js';
import { assistantRoutes } from './modules/assistant/assistant.routes.js';
import multipart from '@fastify/multipart';
import { adminRoutes } from './modules/admin/admin.routes.js';
import { adminDeleteRoutes } from './modules/admin/admin-delete.routes.js';
import { adminAuditRoutes } from './modules/admin/admin-audit.routes.js';
import { startExpiryReminders } from './modules/billing/expiry-reminder.js';
import { startAuditRetention } from './modules/audit/audit-retention.js';
import { orgStatusRoutes } from './modules/orgs/org-status.routes.js';
import { billingRoutes } from './modules/billing/billing.routes.js';
import { supportRoutes } from './modules/billing/support.routes.js';
import { adminSupportRoutes } from './modules/admin/admin-support.routes.js';
import { adminPaymentRoutes } from './modules/admin/admin-payments.routes.js';
import { organizationRoutes } from './modules/orgs/orgs.routes.js';
import { joinRoutes } from './modules/orgs/join.routes.js';
import { announcementRoutes } from './modules/orgs/announcements.routes.js';
import { chatRoutes } from './modules/chat/chat.routes.js';
import { nationalIdRoutes } from './modules/employees/national-id.routes.js';

const app = Fastify({
  logger: true,
  // Cho phép request lớn (ảnh, tệp chat); giới hạn từng tệp do multipart kiểm soát riêng
  bodyLimit: 30 * 1024 * 1024,
  // Môi trường thật: Backend đứng sau Caddy, nên tin địa chỉ IP thật mà Caddy chuyển tiếp
  trustProxy: env.NODE_ENV === 'production',
});

// Lỗi phía máy chủ (5xx): ghi chi tiết vào log nhưng KHÔNG trả nội dung nội bộ ra ngoài.
// Lỗi phía người dùng (4xx, ví dụ vượt giới hạn số lần thử): giữ nguyên thông báo.
app.setErrorHandler((error: FastifyError, request, reply) => {
  const status = error.statusCode ?? 500;
  if (status >= 500) {
    request.log.error({ err: error }, 'Loi may chu');
    return reply.code(500).send({ message: 'May chu gap su co' });
  }
  return reply.code(status).send({ message: error.message });
});

// CORS: chỉ cho phép trang web ở địa chỉ APP_URL gọi vào API.
await app.register(cors, {
  origin: new URL(env.APP_URL).origin,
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

// Nhận tệp tải lên: phải đăng ký TRƯỚC mọi route có tải tệp (ảnh hồ sơ, hỗ trợ, chat)
await app.register(multipart, { limits: { fileSize: 25 * 1024 * 1024, files: 1, fields: 5 } });
await app.register(authRoutes);
await app.register(registerRoutes);
await app.register(googleRoutes);
await app.register(userRoutes);
await app.register(departmentRoutes);
await app.register(positionRoutes);
await app.register(employeeRoutes);
await app.register(employeeAccountRoutes);
await app.register(meRoutes);
await app.register(nationalIdRoutes);
await app.register(attendanceRoutes);
await app.register(attendanceAdminRoutes);
await app.register(leaveRoutes);
await app.register(dashboardRoutes);
await app.register(auditRoutes);
await app.register(auditPinRoutes);
await app.register(orgRoutes);
await app.register(organizationRoutes);
await app.register(joinRoutes);
await app.register(announcementRoutes);
await app.register(adminRoutes);
await app.register(adminDeleteRoutes);
await app.register(adminAuditRoutes);
await app.register(orgStatusRoutes);
await app.register(billingRoutes);
await app.register(supportRoutes);
await app.register(adminSupportRoutes);
await app.register(adminPaymentRoutes);
  await app.register(taskRoutes);
await app.register(notificationRoutes);
await app.register(salaryRoutes);
await app.register(payrollRoutes);
await app.register(payPinRoutes);
await app.register(chatRoutes);
await app.register(assistantRoutes); // trợ lý ảo

startExpiryReminders();
startAuditRetention();
startPhotoRetention();

const start = async () => {
  try {
    await app.listen({ port: 3000, host: '127.0.0.1' });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
};

start();
