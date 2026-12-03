import { companyDateString } from '../../config/time.js';
import { prisma } from '../../lib/prisma.js';
import { DEFAULT_SUGGESTIONS } from './types.js';
import type { Answer } from './types.js';

export type OpenTask = { title: string; status: string; priority: string | null; due: Date | null };

type Layout = {
  table: string;
  assignee: string;
  title: string;
  status: string;
  priority: string | null;
  due: string | null;
  names: string[];
};

// Chỉ cho phép tên bảng và tên cột an toàn (chữ thường, số, gạch dưới) vào câu truy vấn
const SAFE_NAME = /^[a-z_][a-z0-9_]*$/;
const CLOSED = "('DONE', 'COMPLETED', 'CANCELLED', 'CLOSED')";
let layoutCache: Layout | null = null;

// Dò tên bảng và tên cột của công việc từ chính cơ sở dữ liệu
async function discoverLayout(): Promise<Layout | null> {
  if (layoutCache) return layoutCache;

  const tables = await prisma.$queryRaw<{ table_name: string }[]>`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name IN ('tasks', 'task')`;
  const table = tables[0]?.table_name;
  if (!table || !SAFE_NAME.test(table)) return null;

  const rows = await prisma.$queryRaw<{ column_name: string }[]>`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = ${table}`;
  const names = rows.map((r) => r.column_name).filter((n) => SAFE_NAME.test(n));

  const pick = (exact: string[], pattern?: RegExp): string | null =>
    exact.find((n) => names.includes(n)) ?? (pattern ? (names.find((n) => pattern.test(n)) ?? null) : null);

  const assignee = pick(['assignee_id', 'assigned_to_id', 'assignee_employee_id'], /^assign\w*_id$/);
  const title = pick(['title', 'name']);
  const status = pick(['status']);
  if (!assignee || !title || !status) return null;

  layoutCache = {
    table,
    assignee,
    title,
    status,
    priority: pick(['priority']),
    due: pick(['due_date', 'due_at', 'deadline'], /due/),
    names,
  };
  return layoutCache;
}

// Việc đang mở được giao cho chính nhân viên này (tối đa 8, sắp theo hạn). null nếu chưa dò được cấu trúc bảng.
export async function listOpenTasks(employeeId: string): Promise<OpenTask[] | null> {
  const layout = await discoverLayout();
  if (!layout) return null;

  const priority = layout.priority ? `"${layout.priority}"::text` : 'NULL';
  const due = layout.due ? `"${layout.due}"` : 'NULL';
  const sql =
    `SELECT "${layout.title}"::text AS title, "${layout.status}"::text AS status, ${priority} AS priority, ${due} AS due ` +
    `FROM "${layout.table}" ` +
    `WHERE "${layout.assignee}"::text = $1 AND "${layout.status}"::text NOT IN ${CLOSED} ` +
    `ORDER BY due ASC NULLS LAST LIMIT 8`;

  return prisma.$queryRawUnsafe<OpenTask[]>(sql, employeeId);
}

type Creator = { title: string; creator: string | null };

// Người giao (người tạo) các việc đang mở của chính nhân viên này. null nếu không dò được cột.
export async function listTaskCreators(employeeId: string): Promise<Creator[] | null> {
  const layout = await discoverLayout();
  if (!layout) return null;

  const creatorCol =
    ['created_by_id', 'creator_id', 'created_by', 'creator_employee_id'].find((n) => layout.names.includes(n)) ??
    layout.names.find((n) => /^creat\w*_id$/.test(n)) ??
    null;
  if (!creatorCol) return null;

  const empCols = await prisma.$queryRaw<{ column_name: string }[]>`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'employees'`;
  const empNames = empCols.map((r) => r.column_name).filter((n) => SAFE_NAME.test(n));
  const nameCol = ['full_name', 'name'].find((n) => empNames.includes(n));
  if (!nameCol) return null;

  const join = empNames.includes('user_id')
    ? `(e."id"::text = t."${creatorCol}"::text OR e."user_id"::text = t."${creatorCol}"::text)`
    : `e."id"::text = t."${creatorCol}"::text`;
  const order = layout.due ? `t."${layout.due}" ASC NULLS LAST` : `t."${layout.title}"`;

  const sql =
    `SELECT t."${layout.title}"::text AS title, e."${nameCol}"::text AS creator ` +
    `FROM "${layout.table}" t LEFT JOIN "employees" e ON ${join} ` +
    `WHERE t."${layout.assignee}"::text = $1 AND t."${layout.status}"::text NOT IN ${CLOSED} ` +
    `ORDER BY ${order} LIMIT 8`;

  return prisma.$queryRawUnsafe<Creator[]>(sql, employeeId);
}

export function statusLabel(status: string): string {
  switch (status) {
    case 'TODO':
      return 'cần làm';
    case 'IN_PROGRESS':
      return 'đang làm';
    case 'REVIEW':
      return 'chờ duyệt';
    default:
      return status;
  }
}

export function priorityLabel(priority: string | null): string {
  switch (priority) {
    case 'LOW':
      return 'thấp';
    case 'MEDIUM':
      return 'trung bình';
    case 'HIGH':
      return 'cao';
    case 'URGENT':
      return 'khẩn';
    default:
      return priority ?? '';
  }
}

export function formatDue(due: Date | null): string {
  if (!due) return 'chưa đặt hạn';
  const [year, month, day] = due.toISOString().slice(0, 10).split('-');
  return `${day}/${month}/${year}`;
}

// Câu trả lời cố định (không qua AI) về công việc của chính người hỏi
export async function answerMyTasks(employeeId: string): Promise<Answer> {
  const action = { label: 'Mở trang Công việc', to: '/tasks' };

  let tasks: OpenTask[] | null = null;
  try {
    tasks = await listOpenTasks(employeeId);
  } catch (err) {
    console.error('Loi tra cuu cong viec:', err instanceof Error ? err.message : err);
  }

  if (tasks === null) {
    return {
      reply: 'Mình chưa tra được danh sách công việc của bạn lúc này. Bạn mở mục Công việc để xem nhé.',
      action,
      suggestions: DEFAULT_SUGGESTIONS,
    };
  }
  if (tasks.length === 0) {
    return { reply: 'Hiện bạn không có công việc nào đang mở được giao cho bạn.', action, suggestions: DEFAULT_SUGGESTIONS };
  }

  const today = new Date(`${companyDateString()}T00:00:00.000Z`);
  const lines = tasks.map((t) => {
    const overdue = t.due !== null && t.due.getTime() < today.getTime();
    const parts = [`${t.title}`, statusLabel(t.status), `hạn ${formatDue(t.due)}${overdue ? ' (quá hạn)' : ''}`];
    return `• ${parts.join(' | ')}`;
  });

  return {
    reply: [`Bạn có ${tasks.length} công việc đang mở (sắp theo hạn, tối đa 8):`, ...lines].join('\n'),
    action,
    suggestions: DEFAULT_SUGGESTIONS,
  };
}

// Câu trả lời cố định về NGƯỜI GIAO việc (không gửi tên cho dịch vụ AI)
export async function answerTaskAssigners(employeeId: string): Promise<Answer> {
  const action = { label: 'Mở trang Công việc', to: '/tasks' };

  let rows: Creator[] | null = null;
  try {
    rows = await listTaskCreators(employeeId);
  } catch (err) {
    console.error('Loi tra cuu nguoi giao viec:', err instanceof Error ? err.message : err);
  }

  if (rows === null) {
    return {
      reply: 'Mình chưa tra được người giao việc lúc này. Bạn mở mục Công việc, bấm vào từng việc để xem người giao nhé.',
      action,
      suggestions: DEFAULT_SUGGESTIONS,
    };
  }
  if (rows.length === 0) {
    return { reply: 'Hiện bạn không có công việc nào đang mở được giao cho bạn.', action, suggestions: DEFAULT_SUGGESTIONS };
  }

  const lines = rows.map((r) => `• ${r.title}: ${r.creator ? `do ${r.creator} giao` : 'chưa rõ người giao'}`);
  return {
    reply: ['Người giao các việc đang mở của bạn:', ...lines].join('\n'),
    action,
    suggestions: DEFAULT_SUGGESTIONS,
  };
}
