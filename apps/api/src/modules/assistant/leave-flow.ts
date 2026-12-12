import type { FastifyInstance } from 'fastify';
import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';
import { NO_PROFILE } from './knowledge.js';
import { buildLeavePlan, describePlan, lite, typeLabel } from './leave-calc.js';
import type { LeavePlan } from './leave-calc.js';
import { normalize } from './nlu.js';
import { DEFAULT_SUGGESTIONS } from './types.js';
import type { Answer } from './types.js';

type Logger = FastifyInstance['log'];

const DRAFT_TTL_MS = 5 * 60 * 1000;
const MAX_DRAFTS = 500;
const drafts = new Map<string, { at: number; plan: LeavePlan }>();

const LEAVE_PAGE = { label: 'Mở trang Nghỉ phép', to: '/leave' };

// Tổ chức đang chọn của từng người hỏi, để gửi đơn vào đúng tổ chức
const orgByUser = new Map<string, string>();
export function employeeWhere(userId: string): { userId: string; orgId?: string } {
  const orgId = orgByUser.get(userId);
  return orgId ? { userId, orgId } : { userId };
}
export function rememberOrg(userId: string, header: string | string[] | undefined): void {
  const value = Array.isArray(header) ? header[0] : header;
  if (value) orgByUser.set(userId, value);
  else orgByUser.delete(userId);
}

const CONFIRM = new Set(['xac nhan', 'dong y', 'gui don', 'gui di', 'gui', 'ok', 'oke', 'yes', 'co', 'vang']);
const CANCEL = new Set(['huy', 'huy don', 'khong', 'thoi', 'bo', 'bo qua', 'khong gui', 'thoi khong']);

// Câu hỏi về trạng thái đơn cũ không phải là yêu cầu xin nghỉ mới
const NOT_A_REQUEST = /(duyet chua|trang thai|don cua toi|da duyet|bi tu choi)/;
// Câu có ý "tính thử", không phải xin nghỉ thật
const PREVIEW = /\b(neu|gia su|tinh truoc|tinh thu|thu tinh|tinh xem|con bao nhieu|con may|bao nhieu ngay)\b/;

// Các đường có thể là chức năng gửi đơn nghỉ (thử lần lượt)
const SUBMIT_URLS = ['/leave/requests', '/leave-requests', '/leaves', '/leave'];

function getDraft(userId: string): LeavePlan | null {
  const entry = drafts.get(userId);
  if (!entry) return null;
  if (Date.now() - entry.at > DRAFT_TTL_MS) {
    drafts.delete(userId);
    return null;
  }
  return entry.plan;
}

function saveDraft(userId: string, plan: LeavePlan): void {
  drafts.set(userId, { at: Date.now(), plan });
  if (drafts.size > MAX_DRAFTS) {
    const oldest = drafts.keys().next().value;
    if (oldest !== undefined) drafts.delete(oldest);
  }
}

function plain(reply: string, extra?: Partial<Answer>): Answer {
  return { reply, suggestions: DEFAULT_SUGGESTIONS, ...extra };
}

// Câu xin nghỉ hoặc tính trước ngày nghỉ. null = không phải loại câu này.
export async function handleLeaveMessage(userId: string, message: string): Promise<Answer | null> {
  const text = lite(message);
  if (!/\bnghi\b/.test(text) || NOT_A_REQUEST.test(text)) return null;

  const employee = await prisma.employee.findFirst({ where: employeeWhere(userId), select: { id: true } });
  if (!employee) return null;

  const result = await buildLeavePlan(employee.id, message);
  if (result === null) return null;
  if (!result.ok) return plain(result.message, { action: LEAVE_PAGE });

  const plan = result.plan;

  if (PREVIEW.test(text)) {
    return plain(describePlan(plan, 'preview'), { action: LEAVE_PAGE });
  }
  if (!env.ASSISTANT_CAN_SUBMIT_LEAVE) {
    return plain(describePlan(plan, 'off'), { action: LEAVE_PAGE });
  }

  saveDraft(userId, plan);
  return plain(describePlan(plan, 'draft'), { suggestions: ['Xác nhận', 'Hủy'] });
}

// Trả lời "Xác nhận" hoặc "Hủy" cho bản nháp đang có. null = không có nháp hoặc câu không liên quan.
export async function handleDraftReply(
  app: FastifyInstance,
  userId: string,
  authorization: string | undefined,
  message: string,
  log: Logger,
): Promise<Answer | null> {
  const plan = getDraft(userId);
  if (!plan) return null;

  const text = normalize(message);

  if (CANCEL.has(text)) {
    drafts.delete(userId);
    return plain('Mình đã hủy bản nháp, chưa có đơn nào được gửi.');
  }
  if (!CONFIRM.has(text)) return null;

  drafts.delete(userId);

  if (!env.ASSISTANT_CAN_SUBMIT_LEAVE) {
    return plain('Tính năng gửi đơn tự động đang tắt, bạn mở trang Nghỉ phép để gửi đơn nhé.', { action: LEAVE_PAGE });
  }
  if (!authorization) {
    return plain('Phiên đăng nhập không hợp lệ. Bạn đăng nhập lại rồi thử nhé.');
  }

  const url = SUBMIT_URLS.find((candidate) => app.hasRoute({ method: 'POST', url: candidate }));
  if (!url) {
    return plain('Mình chưa tìm thấy chức năng gửi đơn nghỉ. Bạn mở trang Nghỉ phép để gửi đơn nhé.', { action: LEAVE_PAGE });
  }

  // Gửi bằng chính chức năng Nghỉ phép với quyền của người hỏi: mọi quy tắc duyệt, thông báo, nhật ký vẫn chạy
  const response = await app.inject({
    method: 'POST',
    url,
    headers: { authorization, ...(orgByUser.get(userId) ? { 'x-org-id': orgByUser.get(userId) as string } : {}) },
    payload: { type: plan.type, startDate: plan.start, endDate: plan.end, reason: plan.reason },
  });
  log.info({ status: response.statusCode }, 'Tro ly gui don nghi');

  if (response.statusCode >= 200 && response.statusCode < 300) {
    return plain(
      `Đã gửi đơn ${typeLabel(plan.type).toLowerCase()} (${plan.days} ngày làm việc), trạng thái chờ duyệt. Bạn theo dõi ở trang Nghỉ phép nhé.`,
      { action: LEAVE_PAGE },
    );
  }

  let detail = '';
  try {
    const body = response.json() as { message?: unknown };
    if (typeof body.message === 'string') detail = body.message.slice(0, 200);
  } catch {
    // Bỏ qua nếu không đọc được nội dung lỗi
  }
  return plain(
    `Chưa gửi được đơn${detail ? ` (hệ thống báo: ${detail})` : ''}. Bạn có thể gửi đơn ở trang Nghỉ phép.`,
    { action: LEAVE_PAGE },
  );
}
