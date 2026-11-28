import { apiFetch } from './http';

export type AppNotification = {
  id: string;
  type: string;
  title: string;
  taskId: string | null;
  read: boolean;
  createdAt: string;
};

export type NotificationsResponse = {
  unreadCount: number;
  items: AppNotification[];
};

export function listNotifications(signal?: AbortSignal) {
  return apiFetch<NotificationsResponse>('/notifications', { signal });
}

export function markRead(id: string) {
  return apiFetch<void>(`/notifications/${id}/read`, { method: 'POST' });
}

export function markAllRead() {
  return apiFetch<void>('/notifications/read-all', { method: 'POST' });
}