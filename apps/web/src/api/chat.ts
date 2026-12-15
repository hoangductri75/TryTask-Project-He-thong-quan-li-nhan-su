import { ApiError, apiFetch, apiRaw } from './http';

export type ChatFile = { name: string; type: string; size: number };

export type ReplyInfo = { id: string; senderName: string; body: string; fileName: string | null; deleted: boolean };
export type Reaction = { emoji: string; count: number; mine: boolean };

export const EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏'] as const;

export type ChatMessage = {
  id: string;
  conversationId: string;
  senderId: string;
  senderName?: string;
  body: string;
  createdAt: string;
  file: ChatFile | null;
  edited: boolean;
  deleted: boolean;
  pinned: boolean;
  replyTo: ReplyInfo | null;
  reactions: Reaction[];
};

export type SearchResult = ChatMessage & { conversationName: string };

export type Conversation = {
  id: string;
  type: 'DIRECT' | 'GROUP';
  name: string;
  avatarUrl: string | null;
  peerUserId: string | null;
  online: boolean;
  createdById: string;
  memberCount: number;
  members: { userId: string; name: string; avatarUrl: string | null }[];
  lastMessageAt: string;
  lastMessage: ChatMessage | null;
  unread: number;
};

export type ChatPerson = {
  userId: string;
  name: string;
  avatarUrl: string | null;
  online: boolean;
  roleName: string;
};

export async function listConversations() {
  return apiFetch<{ conversations: Conversation[]; canCreateGroup: boolean }>('/chat/conversations');
}

export async function listPeople(search?: string) {
  const q = search ? `?search=${encodeURIComponent(search)}` : '';
  return apiFetch<{ people: ChatPerson[]; canCreateGroup: boolean }>(`/chat/people${q}`);
}

export async function openDirect(userId: string) {
  const data = await apiFetch<{ conversation: Conversation }>('/chat/conversations', {
    method: 'POST',
    body: JSON.stringify({ type: 'DIRECT', userId }),
  });
  return data.conversation;
}

export async function createGroup(name: string, userIds: string[]) {
  const data = await apiFetch<{ conversation: Conversation }>('/chat/conversations', {
    method: 'POST',
    body: JSON.stringify({ type: 'GROUP', name, userIds }),
  });
  return data.conversation;
}

export async function listMessages(id: string, signal?: AbortSignal, before?: string) {
  const qs = before ? `?before=${encodeURIComponent(before)}` : '';
  return apiFetch<{ messages: ChatMessage[]; hasMore: boolean }>(`/chat/conversations/${id}/messages${qs}`, { signal });
}

export async function sendText(id: string, body: string, replyToId?: string) {
  const data = await apiFetch<{ message: ChatMessage }>(`/chat/conversations/${id}/messages`, {
    method: 'POST',
    body: JSON.stringify({ body, replyToId }),
  });
  return data.message;
}

export async function getMessage(id: string) {
  const data = await apiFetch<{ message: ChatMessage }>(`/chat/messages/${id}`);
  return data.message;
}

export async function editMessage(id: string, body: string) {
  const data = await apiFetch<{ message: ChatMessage }>(`/chat/messages/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ body }),
  });
  return data.message;
}

export function recallMessage(id: string) {
  return apiFetch<void>(`/chat/messages/${id}`, { method: 'DELETE' });
}

export function toggleReaction(id: string, emoji: string) {
  return apiFetch<void>(`/chat/messages/${id}/reactions`, { method: 'POST', body: JSON.stringify({ emoji }) });
}

export function togglePin(id: string) {
  return apiFetch<void>(`/chat/messages/${id}/pin`, { method: 'POST' });
}

export async function listPins(conversationId: string) {
  const data = await apiFetch<{ messages: ChatMessage[] }>(`/chat/conversations/${conversationId}/pins`);
  return data.messages;
}

export async function listSharedFiles(conversationId: string) {
  const data = await apiFetch<{ messages: ChatMessage[] }>(`/chat/conversations/${conversationId}/files`);
  return data.messages;
}

export async function searchMessages(q: string, conversationId?: string, signal?: AbortSignal) {
  const params = new URLSearchParams({ q });
  if (conversationId) params.set('conversationId', conversationId);
  const data = await apiFetch<{ results: SearchResult[] }>(`/chat/search?${params.toString()}`, { signal });
  return data.results;
}

export async function renameGroup(id: string, name: string) {
  const data = await apiFetch<{ conversation: Conversation }>(`/chat/conversations/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ name }),
  });
  return data.conversation;
}

export async function addGroupMembers(id: string, userIds: string[]) {
  const data = await apiFetch<{ conversation: Conversation }>(`/chat/conversations/${id}/members`, {
    method: 'POST',
    body: JSON.stringify({ userIds }),
  });
  return data.conversation;
}

export async function removeGroupMember(id: string, userId: string) {
  const data = await apiFetch<{ conversation: Conversation }>(`/chat/conversations/${id}/members/${userId}`, {
    method: 'DELETE',
  });
  return data.conversation;
}

export function leaveGroup(id: string) {
  return apiFetch<void>(`/chat/conversations/${id}/leave`, { method: 'POST' });
}

export async function sendFile(id: string, file: File, body = '') {
  const form = new FormData();
  form.append('body', body); // trường văn bản phải đứng trước tệp
  form.append('file', file);
  const data = await apiFetch<{ message: ChatMessage }>(`/chat/conversations/${id}/files`, {
    method: 'POST',
    body: form,
  });
  return data.message;
}

export async function markRead(id: string) {
  await apiFetch<void>(`/chat/conversations/${id}/read`, { method: 'POST' });
}

export type CallSignalType = 'invite' | 'accept' | 'reject' | 'offer' | 'answer' | 'ice' | 'hangup';

export async function sendSignal(conversationId: string, type: CallSignalType, extra: { video?: boolean; data?: unknown } = {}) {
  await apiFetch<void>('/chat/call/signal', {
    method: 'POST',
    body: JSON.stringify({ conversationId, type, ...extra }),
  });
}

export type CallEvent = {
  orgId: string;
  conversationId: string;
  from: string;
  fromName: string;
  type: CallSignalType;
  video: boolean;
  data: unknown;
};

export type StreamHandlers = {
  onMessage: (e: { orgId: string; message: ChatMessage }) => void;
  onConversation: (e: { orgId: string; id: string }) => void;
  onMessageUpdate: (e: { orgId: string; conversationId: string; messageId: string }) => void;
  onCall: (e: CallEvent) => void;
};

// Nghe luồng sự kiện của máy chủ; tự nối lại khi mất kết nối. Trả về hàm dừng.
export function connectStream(handlers: StreamHandlers): () => void {
  const controller = new AbortController();
  let stopped = false;

  const dispatch = (event: string, raw: string) => {
    try {
      const data = JSON.parse(raw);
      if (event === 'message') handlers.onMessage(data);
      else if (event === 'conversation') handlers.onConversation(data);
      else if (event === 'message_update') handlers.onMessageUpdate(data);
      else if (event === 'call') handlers.onCall(data);
    } catch {
      // Bỏ qua gói tin hỏng
    }
  };

  const run = async () => {
    let delay = 1000;
    while (!stopped) {
      try {
        const res = await apiRaw('/chat/stream', {
          signal: controller.signal,
          headers: { Accept: 'text/event-stream' },
        });
        if (!res.ok || !res.body) throw new ApiError(res.status, 'stream');
        delay = 1000;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let index: number;
          while ((index = buffer.indexOf('\n\n')) >= 0) {
            const block = buffer.slice(0, index);
            buffer = buffer.slice(index + 2);
            let event = 'message';
            let data = '';
            for (const line of block.split('\n')) {
              if (line.startsWith('event:')) event = line.slice(6).trim();
              else if (line.startsWith('data:')) data += line.slice(5).trim();
            }
            if (data) dispatch(event, data);
          }
        }
      } catch {
        if (stopped) return;
      }
      if (stopped) return;
      await new Promise((r) => setTimeout(r, delay));
      delay = Math.min(delay * 2, 15000);
    }
  };

  void run();
  return () => {
    stopped = true;
    controller.abort();
  };
}
