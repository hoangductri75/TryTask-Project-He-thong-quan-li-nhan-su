import type { ServerResponse } from 'node:http';

// Danh sách kết nối đang mở của từng người dùng (chat theo thời gian thực qua Server-Sent Events).
// Chỉ lưu trong bộ nhớ của một máy chủ; nhiều máy chủ cần thêm Redis (chưa cần ở quy mô hiện tại).
const streams = new Map<string, Set<ServerResponse>>();

export function addStream(userId: string, res: ServerResponse) {
  const set = streams.get(userId) ?? new Set<ServerResponse>();
  set.add(res);
  streams.set(userId, set);
}

export function removeStream(userId: string, res: ServerResponse) {
  const set = streams.get(userId);
  if (!set) return;
  set.delete(res);
  if (set.size === 0) streams.delete(userId);
}

export function isOnline(userId: string): boolean {
  return (streams.get(userId)?.size ?? 0) > 0;
}

export function pushTo(userIds: Iterable<string>, event: string, data: unknown) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const id of userIds) {
    for (const res of streams.get(id) ?? []) {
      try {
        res.write(payload);
      } catch {
        // Kết nối đã đóng: sẽ được dọn khi sự kiện close xảy ra
      }
    }
  }
}
