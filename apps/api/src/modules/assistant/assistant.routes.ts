import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { formatIssues } from '../../lib/validation.js';
import { authenticate } from '../../middlewares/auth.js';
import { FALLBACK, KNOWLEDGE, NO_PROFILE, TASKS_PLACEHOLDER } from './knowledge.js';
import { answerAttendanceToday, answerLeaveBalance, answerMyLeaveRequests } from './lookups.js';
import { detectIntent } from './nlu.js';
import type { Answer } from './types.js';

const askSchema = z.object({ message: z.string().trim().min(1).max(300) });

async function answerQuestion(userId: string, message: string): Promise<Answer> {
  const intent = detectIntent(message);
  if (!intent) return FALLBACK;

  // Hướng dẫn và giao tiếp: không cần dữ liệu cá nhân
  const fixed = KNOWLEDGE[intent];
  if (fixed) return fixed;

  // Tra dữ liệu: luôn lấy hồ sơ từ TÀI KHOẢN ĐANG ĐĂNG NHẬP, không bao giờ từ nội dung câu hỏi
  const employee = await prisma.employee.findUnique({
    where: { userId },
    select: { id: true },
  });
  if (!employee) return NO_PROFILE;

  switch (intent) {
    case 'leave_balance':
      return answerLeaveBalance(employee.id);
    case 'attendance_today':
      return answerAttendanceToday(employee.id);
    case 'my_leave_requests':
      return answerMyLeaveRequests(employee.id);
    case 'tasks':
      return TASKS_PLACEHOLDER;
    default:
      return FALLBACK;
  }
}

export async function assistantRoutes(app: FastifyInstance) {
  // Dữ liệu cá nhân không được lưu trong bộ nhớ đệm
  app.addHook('onRequest', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store');
  });

  app.post(
    '/assistant/ask',
    { preHandler: authenticate, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const parsed = askSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send(formatIssues(parsed.error));
      }
      return answerQuestion(request.user.sub, parsed.data.message);
    },
  );
}