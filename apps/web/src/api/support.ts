import { apiFetch } from './http';

export type ChatFile = { name: string; type: string; size: number };
export type ChatMessage = {
  id: string;
  fromPlatform: boolean;
  body: string;
  createdAt: string;
  file: ChatFile | null;
};

function withFile(body: string, file: File): FormData {
  const form = new FormData();
  if (body) form.append('body', body); // phải đứng trước tệp
  form.append('file', file);
  return form;
}

export async function orgListMessages(orgId: string): Promise<ChatMessage[]> {
  const data = await apiFetch<{ messages: ChatMessage[] }>(`/orgs/${orgId}/support/messages`);
  return data.messages;
}

export function orgSendMessage(orgId: string, body: string, file?: File | null) {
  if (file) {
    return apiFetch<void>(`/orgs/${orgId}/support/upload`, { method: 'POST', body: withFile(body, file) });
  }
  return apiFetch<void>(`/orgs/${orgId}/support/messages`, {
    method: 'POST',
    body: JSON.stringify({ body }),
  });
}

export async function adminListMessages(orgId: string): Promise<ChatMessage[]> {
  const data = await apiFetch<{ messages: ChatMessage[] }>(`/admin/support/${orgId}/messages`);
  return data.messages;
}

export function adminSendMessage(orgId: string, body: string, file?: File | null) {
  if (file) {
    return apiFetch<void>(`/admin/support/${orgId}/upload`, { method: 'POST', body: withFile(body, file) });
  }
  return apiFetch<void>(`/admin/support/${orgId}/messages`, {
    method: 'POST',
    body: JSON.stringify({ body }),
  });
}