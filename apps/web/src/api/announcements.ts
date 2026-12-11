import { apiFetch } from './http';

export type AnnouncementItem = {
  id: string;
  authorId: string;
  authorName: string;
  title: string;
  body: string;
  createdAt: string;
};

export async function listAnnouncements(
  orgId: string,
  signal?: AbortSignal,
): Promise<AnnouncementItem[]> {
  const data = await apiFetch<{ announcements: AnnouncementItem[] }>(
    `/orgs/${orgId}/announcements`,
    { signal },
  );
  return data.announcements;
}

export function createAnnouncement(orgId: string, input: { title: string; body: string }) {
  return apiFetch<{ announcement: { id: string }; notified: number }>(
    `/orgs/${orgId}/announcements`,
    { method: 'POST', body: JSON.stringify(input) },
  );
}

export function deleteAnnouncement(orgId: string, id: string) {
  return apiFetch<void>(`/orgs/${orgId}/announcements/${id}`, { method: 'DELETE' });
}