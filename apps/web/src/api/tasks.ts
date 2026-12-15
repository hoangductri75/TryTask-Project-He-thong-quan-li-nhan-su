import { apiDownload, apiFetch } from './http';

export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'REVIEW' | 'DONE';
export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH';
export type TaskView = 'MINE' | 'TEAM' | 'ALL' | 'APPROVAL';
export type ApprovalStatus = 'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED';

export type Task = {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string | null; // YYYY-MM-DD
  completedAt: string | null;
  createdAt: string;
  creator: { name: string };
  assignee: { id: string; fullName: string; employeeCode: string } | null;
  approver: { id: string; fullName: string; employeeCode: string } | null;
  approvalStatus: ApprovalStatus;
  approvalNote: string | null;
  approvalAt: string | null;
  permissions: { canEdit: boolean; canChangeStatus: boolean; canDelete: boolean; canDecide: boolean };
};

export type TaskComment = {
  id: string;
  content: string;
  createdAt: string;
  author: string;
};

export type TaskAttachment = { id: string; name: string; type: string; size: number; createdAt: string; canDelete: boolean };

export type Assignee = { id: string; fullName: string; employeeCode: string };

export type TaskInput = {
  title: string;
  description: string | null;
  priority: TaskPriority;
  dueDate: string | null;
  assigneeId: string | null;
  approverId: string | null;
};

export async function listTasks(
  view: TaskView,
  status: TaskStatus | undefined,
  signal?: AbortSignal,
): Promise<Task[]> {
  const params = new URLSearchParams({ view });
  if (status) params.set('status', status);
  const data = await apiFetch<{ tasks: Task[] }>(`/tasks?${params.toString()}`, { signal });
  return data.tasks;
}

export function getTask(id: string, signal?: AbortSignal) {
  return apiFetch<{ task: Task; comments: TaskComment[]; attachments: TaskAttachment[] }>(`/tasks/${id}`, { signal });
}

export async function listAssignees(): Promise<Assignee[]> {
  const data = await apiFetch<{ assignees: Assignee[] }>('/tasks/assignees');
  return data.assignees;
}

export async function listApprovers(): Promise<Assignee[]> {
  const data = await apiFetch<{ approvers: Assignee[] }>('/tasks/approvers');
  return data.approvers;
}

export function decideApproval(id: string, decision: 'APPROVED' | 'REJECTED', note?: string) {
  return apiFetch<{ task: Task }>(`/tasks/${id}/approval`, {
    method: 'POST',
    body: JSON.stringify({ decision, note }),
  });
}

export function createTask(input: TaskInput) {
  return apiFetch<{ task: Task }>('/tasks', { method: 'POST', body: JSON.stringify(input) });
}

export function updateTask(id: string, input: TaskInput) {
  return apiFetch<{ task: Task }>(`/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(input) });
}

export function changeTaskStatus(id: string, status: TaskStatus) {
  return apiFetch<{ task: Task }>(`/tasks/${id}/status`, {
    method: 'POST',
    body: JSON.stringify({ status }),
  });
}

export function deleteTask(id: string) {
  return apiFetch<void>(`/tasks/${id}`, { method: 'DELETE' });
}

export function addComment(id: string, content: string) {
  return apiFetch<{ comment: TaskComment }>(`/tasks/${id}/comments`, {
    method: 'POST',
    body: JSON.stringify({ content }),
  });
}

export async function uploadTaskFile(taskId: string, file: File) {
  const form = new FormData();
  form.append('file', file);
  const data = await apiFetch<{ attachment: TaskAttachment }>(`/tasks/${taskId}/files`, { method: 'POST', body: form });
  return data.attachment;
}

export function deleteTaskFile(fileId: string) {
  return apiFetch<void>(`/tasks/files/${fileId}`, { method: 'DELETE' });
}

// Tải tệp về máy (cần gửi kèm đăng nhập nên không dùng liên kết thường)
export async function downloadTaskFile(att: TaskAttachment) {
  const blob = await apiDownload(`/tasks/files/${att.id}`);
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = att.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(href);
}
