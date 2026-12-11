import { prisma } from '../../lib/prisma.js';
import { DEFAULT_SUGGESTIONS } from './types.js';
import type { Answer } from './types.js';

// Chỉ cho phép tên bảng và tên cột an toàn (chữ thường, số, gạch dưới) vào câu truy vấn
const SAFE_NAME = /^[a-z_][a-z0-9_]*$/;

export type Profile = {
  fullName: string | null;
  code: string | null;
  department: string | null;
  position: string | null;
  hired: Date | null;
};

async function columnsOf(table: string): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ column_name: string }[]>`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = ${table}`;
  return rows.map((r) => r.column_name).filter((n) => SAFE_NAME.test(n));
}

function asText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

// Hồ sơ của chính tài khoản đang đăng nhập (dò tên cột từ cơ sở dữ liệu). null nếu không dò được.
export async function getProfile(userId: string): Promise<Profile | null> {
  const emp = await columnsOf('employees');
  if (!emp.includes('user_id')) return null;

  const has = (name: string): boolean => emp.includes(name);
  const nameCol = ['full_name', 'name'].find(has) ?? null;
  const codeCol = ['employee_code', 'code'].find(has) ?? null;
  const hireCol =
    ['hire_date', 'start_date', 'joined_at', 'join_date', 'hired_at'].find(has) ??
    emp.find((n) => /(hire|join|start)/.test(n)) ??
    null;

  const selects: string[] = ['e."id"::text AS "id"'];
  let joins = '';

  if (nameCol) selects.push(`e."${nameCol}"::text AS "full_name"`);
  if (codeCol) selects.push(`e."${codeCol}"::text AS "code"`);
  if (hireCol) selects.push(`e."${hireCol}" AS "hired"`);

  if (has('department_id')) {
    const dep = await columnsOf('departments');
    if (dep.includes('name')) {
      joins += ' LEFT JOIN "departments" d ON d."id"::text = e."department_id"::text';
      selects.push('d."name"::text AS "department"');
    }
  }
  if (has('position_id')) {
    const pos = await columnsOf('positions');
    const posName = ['name', 'title'].find((n) => pos.includes(n));
    if (posName) {
      joins += ' LEFT JOIN "positions" p ON p."id"::text = e."position_id"::text';
      selects.push(`p."${posName}"::text AS "position"`);
    }
  }

  const sql = `SELECT ${selects.join(', ')} FROM "employees" e${joins} WHERE e."user_id"::text = $1 LIMIT 1`;
  const rows = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(sql, userId);
  const row = rows[0];
  if (!row) return null;

  const hiredRaw = row['hired'];
  return {
    fullName: asText(row['full_name']),
    code: asText(row['code']),
    department: asText(row['department']),
    position: asText(row['position']),
    hired: hiredRaw instanceof Date ? hiredRaw : null,
  };
}

function formatDate(date: Date): string {
  const [year, month, day] = date.toISOString().slice(0, 10).split('-');
  return `${day}/${month}/${year}`;
}

function tenure(hired: Date): string {
  const now = new Date();
  let months = (now.getUTCFullYear() - hired.getUTCFullYear()) * 12 + (now.getUTCMonth() - hired.getUTCMonth());
  if (months < 0) months = 0;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  if (years === 0) return `${rest} tháng`;
  return rest === 0 ? `${years} năm` : `${years} năm ${rest} tháng`;
}

// Gửi cho AI: không có tên, mã nhân viên, email, số điện thoại
export function profileContextLines(p: Profile): string[] {
  const lines: string[] = [];
  if (p.department) lines.push(`Phòng ban: ${p.department}.`);
  if (p.position) lines.push(`Chức vụ: ${p.position}.`);
  if (p.hired) lines.push(`Ngày vào làm: ${formatDate(p.hired)} (khoảng ${tenure(p.hired)}).`);
  return lines;
}

// Câu trả lời cố định (không qua AI) về hồ sơ của chính người hỏi
export async function answerMyProfile(userId: string): Promise<Answer> {
  const action = { label: 'Mở Hồ sơ của tôi', to: '/me' };

  let profile: Profile | null = null;
  try {
    profile = await getProfile(userId);
  } catch (err) {
    console.error('Loi tra cuu ho so:', err instanceof Error ? err.message : err);
  }

  if (!profile) {
    return {
      reply: 'Mình chưa tra được hồ sơ của bạn lúc này. Bạn mở mục Hồ sơ của tôi để xem nhé.',
      action,
      suggestions: DEFAULT_SUGGESTIONS,
    };
  }

  const lines = ['Hồ sơ của bạn:'];
  if (profile.fullName) lines.push(`• Họ tên: ${profile.fullName}`);
  if (profile.code) lines.push(`• Mã nhân viên: ${profile.code}`);
  if (profile.department) lines.push(`• Phòng ban: ${profile.department}`);
  if (profile.position) lines.push(`• Chức vụ: ${profile.position}`);
  if (profile.hired) lines.push(`• Ngày vào làm: ${formatDate(profile.hired)} (khoảng ${tenure(profile.hired)})`);

  return { reply: lines.join('\n'), action, suggestions: DEFAULT_SUGGESTIONS };
}
