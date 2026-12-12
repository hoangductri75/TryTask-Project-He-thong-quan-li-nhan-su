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
import { employeeWhere, handleDraftReply, handleLeaveMessage, rememberOrg } from './leave-flow.js';
import { answerAttendanceToday, answerLeaveBalance, answerMyLeaveRequests } from './lookups.js';
import { getHistory, remember } from './memory.js';
import { detectIntent, normalize } from './nlu.js';
import { answerMyProfile } from './profile-data.js';
import { fetchPayslip, salaryAnswer } from './payslip.js';
import { answerMyTasks, answerTaskAssigners } from './tasks-data.js';
import { DEFAULT_SUGGESTIONS } from './types.js';
import type { Answer } from './types.js';
import { answerMyWork } from './work-data.js';

const askSchema = z.object({ message: z.string().trim().min(1).max(300) });

const AI_NOTE =
  '(Trả lời do AI tạo, có thể chưa chính xác. Câu hỏi tự do được gửi tới dịch vụ AI của Google; vui lòng không nhập thông tin cá nhân.)';

const AI_NOTE_WITH_DATA =
  '(Trả lời do AI tạo, có thể chưa chính xác. Câu hỏi của bạn, kèm vài câu trao đổi trước đó và số liệu tối thiểu của riêng bạn (không kèm tên hay mã nhân viên), được gửi tới dịch vụ AI của Google.)';

const AI_NOTE_SALARY =
  '(Trả lời do AI tạo, có thể chưa chính xác. Câu hỏi của bạn kèm số liệu lương của riêng bạn được gửi tới dịch vụ AI của Google.)';

const SENSITIVE_ANSWER: Answer = {
  reply:
    'Câu hỏi của bạn có vẻ chứa thông tin cá nhân hoặc nhạy cảm (email, số điện thoại, dãy số dài hoặc mật khẩu). Để an toàn, mình không xử lý câu này. Bạn vui lòng đừng nhập thông tin đó vào đây nhé.',
  suggestions: DEFAULT_SUGGESTIONS,
};

const LIMITED_ANSWER: Answer = {
  reply: 'Bạn đã hỏi khá nhiều câu tự do trong thời gian ngắn. Vui lòng thử lại sau ít phút, hoặc dùng các câu gợi ý bên dưới.',
  suggestions: DEFAULT_SUGGESTIONS,
};

// Các cụm cho thấy người dùng hỏi "làm thế nào / ở đâu" (để hướng dẫn thay vì tra dữ liệu)
const HOWTO_WORDS = [
  'the nao',
  'lam sao',
  'lam the nao',
  'nhu the nao',
  'cach',
  'huong dan',
  'o dau',
  'xem o dau',
  'bang cach nao',
  'lam gi de',
];

const ASSIGNER_PATTERN = /\b(ai|nguoi nao) giao\b|\bnguoi giao\b|\bgiao boi\b|\bai giao viec\b/;
const WORK_PATTERN = /\b(so cong|bao nhieu cong|may cong|du cong|ngay cong|cong thang|di lam (may|bao nhieu) ngay)\b/;
const SALARY_PATTERN = /\b(luong|phieu luong|thuc nhan|thu nhap|tien luong)\b/;
const PROFILE_PATTERN =
  /\b(ho so cua toi|thong tin cua toi|thong tin ca nhan cua toi|phong ban cua toi|chuc vu cua toi|ngay vao lam|vao lam khi nao|toi lam o phong nao|toi lam phong nao)\b/;

type Logger = FastifyInstance['log'];
type Resolved = { answer: Answer; keep: boolean }; // keep = có nhớ vào bộ nhớ hội thoại hay không

// Câu hỏi tự do: gửi nội dung câu hỏi cho AI, kèm (nếu bật) số liệu tối thiểu và vài câu trao đổi trước
async function answerFreeText(userId: string, message: string, log: Logger, extra: string[] = []): Promise<Answer> {
  if (!aiEnabled()) return FALLBACK;
  if (looksSensitive(message)) return SENSITIVE_ANSWER;

  let context: AiContext = { text: '', personal: false };
  if (env.ASSISTANT_SHARE_CONTEXT) {
    try {
      context = await buildContext(userId, message, extra);
    } catch (err) {
      // Không lấy được số liệu thì vẫn hỏi AI như bình thường (không kèm số liệu)
      log.error({ err }, 'Loi lay so lieu cho tro ly');
    }
  }

  const history = getHistory(userId);

  try {
    const result = await askAi(userId, message, context.text, history);
    if (result.status === 'ok') {
      const note = extra.length > 0 ? AI_NOTE_SALARY : context.personal || history.length > 0 ? AI_NOTE_WITH_DATA : AI_NOTE;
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

async function resolveAnswer(
  app: FastifyInstance,
  userId: string,
  authorization: string | undefined,
  message: string,
  log: Logger,
): Promise<Resolved> {
  const plain = normalize(message);
  const howto = HOWTO_WORDS.some((k) => ` ${plain} `.includes(` ${k} `));

  // "Xác nhận" hoặc "Hủy" cho bản nháp đơn nghỉ đang có
  const draftReply = await handleDraftReply(app, userId, authorization, message, log);
  if (draftReply) return { answer: draftReply, keep: false };

  // Xin nghỉ hoặc tính trước ngày nghỉ (đọc ngày bằng mã, không qua AI)
  if (!howto) {
    const leaveAnswer = await handleLeaveMessage(userId, message);
    if (leaveAnswer) return { answer: leaveAnswer, keep: false };
  }

  // Các câu tra dữ liệu cá nhân bằng kịch bản (không gửi cho AI, không đưa vào bộ nhớ hội thoại)
  if (!howto && (ASSIGNER_PATTERN.test(plain) || WORK_PATTERN.test(plain))) {
    const employee = await prisma.employee.findFirst({ where: employeeWhere(userId), select: { id: true } });
    if (!employee) return { answer: NO_PROFILE, keep: false };
    const answer = ASSIGNER_PATTERN.test(plain) ? await answerTaskAssigners(employee.id) : await answerMyWork(employee.id);
    return { answer, keep: false };
  }

  if (!howto && PROFILE_PATTERN.test(plain)) {
    return { answer: await answerMyProfile(userId), keep: false };
  }

  if (!howto && SALARY_PATTERN.test(plain)) {
    const lines = await fetchPayslip(app, authorization);
    // Chỉ khi bật cả hai công tắc thì mới cho AI tư vấn dựa trên số liệu lương
    if (env.ASSISTANT_SHARE_SALARY && env.ASSISTANT_SHARE_CONTEXT && aiEnabled() && lines && lines.length > 0) {
      const viaAi = await answerFreeText(userId, message, log, lines);
      if (viaAi !== FALLBACK && viaAi !== LIMITED_ANSWER) return { answer: viaAi, keep: false };
    }
    return { answer: salaryAnswer(lines), keep: false };
  }

  const intent = detectIntent(message);
  if (!intent) return { answer: await answerFreeText(userId, message, log), keep: true };

  // Hướng dẫn và giao tiếp: không cần dữ liệu cá nhân
  const fixed = KNOWLEDGE[intent];
  if (fixed) return { answer: fixed, keep: true };

  // Tra dữ liệu: luôn lấy hồ sơ từ TÀI KHOẢN ĐANG ĐĂNG NHẬP, không bao giờ từ nội dung câu hỏi
  const employee = await prisma.employee.findFirst({ where: employeeWhere(userId), select: { id: true } });
  if (!employee) return { answer: NO_PROFILE, keep: false };

  switch (intent) {
    case 'leave_balance':
      return { answer: await answerLeaveBalance(employee.id), keep: false };
    case 'attendance_today':
      return { answer: await answerAttendanceToday(employee.id), keep: false };
    case 'my_leave_requests':
      return { answer: await answerMyLeaveRequests(employee.id), keep: false };
    case 'tasks': {
      // Luôn có danh sách cố định làm phương án dự phòng; nếu bật AI thì AI tư vấn dựa trên danh sách thật
      const list = await answerMyTasks(employee.id);
      if (!aiEnabled() || !env.ASSISTANT_SHARE_CONTEXT) return { answer: list, keep: false };
      const viaAi = await answerFreeText(userId, message, log);
      return viaAi === FALLBACK || viaAi === LIMITED_ANSWER ? { answer: list, keep: false } : { answer: viaAi, keep: true };
    }
    default:
      return { answer: FALLBACK, keep: false };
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

      const message = parsed.data.message;
      rememberOrg(request.user.sub, request.headers['x-org-id']);
      const resolved = await resolveAnswer(app, request.user.sub, request.headers.authorization, message, request.log);

      // Nhớ câu hỏi và câu trả lời (chỉ trong RAM, tối đa 15 phút); không nhớ câu nhạy cảm hay câu có dữ liệu cá nhân cố định
      if (resolved.keep && !looksSensitive(message)) remember(request.user.sub, message, resolved.answer.reply);

      return resolved.answer;
    },
  );
}
