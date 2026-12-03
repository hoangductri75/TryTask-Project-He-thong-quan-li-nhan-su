// Bộ nhớ hội thoại ngắn hạn, chỉ nằm trong RAM của máy chủ (không ghi đĩa, không ghi cơ sở dữ liệu)
export type Turn = { q: string; a: string };

const TTL_MS = 15 * 60 * 1000;
const MAX_TURNS = 4;
const MAX_USERS = 500;
const store = new Map<string, { at: number; turns: Turn[] }>();

// Bỏ dòng ghi chú "do AI tạo" và cắt ngắn để tiết kiệm hạn mức
function clean(reply: string): string {
  const cut = reply.split('\n\n(Trả lời do AI')[0] ?? reply;
  return cut.slice(0, 600);
}

export function getHistory(userId: string): Turn[] {
  const entry = store.get(userId);
  if (!entry) return [];
  if (Date.now() - entry.at > TTL_MS) {
    store.delete(userId);
    return [];
  }
  return entry.turns;
}

export function remember(userId: string, question: string, reply: string): void {
  const previous = getHistory(userId);
  const turns = [...previous, { q: question.slice(0, 300), a: clean(reply) }].slice(-MAX_TURNS);
  store.set(userId, { at: Date.now(), turns });

  // Giữ bộ nhớ nhỏ: quá nhiều người thì bỏ người cũ nhất
  if (store.size > MAX_USERS) {
    const oldest = store.keys().next().value;
    if (oldest !== undefined) store.delete(oldest);
  }
}
