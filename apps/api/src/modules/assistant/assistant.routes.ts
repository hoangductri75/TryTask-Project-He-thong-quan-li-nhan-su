import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';
import { formatIssues } from '../../lib/validation.js';
import { authenticate } from '../../middlewares/auth.js';
import { aiEnabled, askAi, looksSensitive } from './ai.js';
import { buildContext } from './context.js';
import type { AiContext } from './context.js';
import { FALLBACK, KNOWLEDGE, NO_PROFILE } from './knowledge.js';
import { answerAttendanceToday, answerLeaveBalance, answerMyLeaveRequests } from './lookups.js';
import { getHistory, remember } from './memory.js';
import { detectIntent, normalize } from './nlu.js';
import { answerMyTasks, answerTaskAssigners } from './tasks-data.js';
import { DEFAULT_SUGGESTIONS } from './types.js';
import type { Answer } from './types.js';

const askSchema = z.object({ message: z.string().trim().min(1).max(300) });

const AI_NOTE =
  '(Trả lời do AI tạo, có thể chưa chính xác. Câu hỏi tự do được gửi tới dịch vụ AI của Google; vui lòng không nhập thông tin cá nhân.)';

const AI_NOTE_WITH_DATA =
  '(Trả lời do AI tạo, có thể chưa chính xác. Câu hỏi của bạn, kèm vài câu trao đổi trước đó và số liệu tối thiểu của riêng bạn (không kèm tên hay mã nhân viên), được gửi tới dịch vụ AI của Google.)';

const SENSITIVE_ANSWER: Answer = {
  reply:
    'Câu hỏi của bạn có vẻ chứa thông tin cá nhân hoặc nhạy cảm (email, số điện thoại, dãy số dài hoặc mật khẩu). Để an toàn, mình không xử lý câu này. Bạn vui lòng đừng nhập thông tin đó vào đây nhé.',
  suggestions: DEFAULT_SUGGESTIONS,
};

const LIMITED_ANSWER: Answer = {
  reply: 'Bạn đã hỏi khá nhiều câu tự do trong thời gian ngắn. Vui lòng thử lại sau ít phút, hoặc dùng các câu gợi ý bên dưới.',
  suggestions: DEFAULT_SUGGESTIONS,
};

// Câu hỏi về NGƯỜI GIAO việc: trả lời bằng kịch bản, không gửi tên cho dịch vụ AI
const ASSIGNER_PATTERN = /\b(ai|nguoi nao) giao\b|\bnguoi giao\b|\bgiao boi\b|\bai giao viec\b/;

type Logger = FastifyInstance['log'];

// Câu hỏi tự do: gửi nội dung câu hỏi cho AI, kèm (nếu bật) số liệu tối thiểu và vài câu trao đổi trước
async function answerFreeText(userId: string, message: string, log: Logger): Promise<Answer> {
  if (!aiEnabled()) return FALLBACK;
  if (looksSensitive(message)) return SENSITIVE_ANSWER;

  let context: AiContext = { text: '', personal: false };
  if (env.ASSISTANT_SHARE_CONTEXT) {
    try {
      context = await buildContext(userId, message);
    } catch (err) {
      // Không lấy được số liệu thì vẫn hỏi AI như bình thường (không kèm số liệu)
      log.error({ err }, 'Loi lay so lieu cho tro ly');
    }
  }

  const history = getHistory(userId);

  try {
    const result = await askAi(userId, message, context.text, history);
    if (result.status === 'ok') {
      const note = context.personal || history.length > 0 ? AI_NOTE_WITH_DATA : AI_NOTE;
      return { reply: `${result.text}\n\n${note}`, suggestions: DEFAULT_SUGGESTIONS };
    }
    if (result.status === 'limited') return LIMITED_ANSWER;
    return FALLBACK;
  } catch (err) {
    // Lỗi mạng, hết hạn mức hoặc khóa sai: ghi log (không có nội dung câu hỏi) rồi quay về câu "chưa hiểu"
    log.error({ err }, 'Loi goi AI cho tro ly');
    return FALLBACK;
  }
}

async function resolveAnswer(userId: string, message: string, log: Logger): Promise<Answer> {
  // Người giao việc: cần hồ sơ nhân viên của chính người hỏi
  if (ASSIGNER_PATTERN.test(normalize(message))) {
    const employee = await prisma.employee.findUnique({ where: { userId }, select: { id: true } });
    if (!employee) return NO_PROFILE;
    return answerTaskAssigners(employee.id);
  }

  const intent = detectIntent(message);
  if (!intent) return answerFreeText(userId, message, log);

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
    case 'tasks': {
      // Luôn có danh sách cố định làm phương án dự phòng; nếu bật AI thì AI tư vấn dựa trên danh sách thật
      const list = await answerMyTasks(employee.id);
      if (!aiEnabled() || !env.ASSISTANT_SHARE_CONTEXT) return list;
      const viaAi = await answerFreeText(userId, message, log);
      return viaAi === FALLBACK || viaAi === LIMITED_ANSWER ? list : viaAi;
    }
    default:
      return FALLBACK;
  }
}

async function answerQuestion(userId: string, message: string, log: Logger): Promise<Answer> {
  const answer = await resolveAnswer(userId, message, log);
  // Nhớ câu hỏi và câu trả lời (chỉ trong RAM, tối đa 15 phút); không nhớ câu nhạy cảm
  if (!looksSensitive(message)) remember(userId, message, answer.reply);
  return answer;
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
      return answerQuestion(request.user.sub, parsed.data.message, request.log);
    },
  );
}
