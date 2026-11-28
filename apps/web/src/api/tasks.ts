import { apiFetch } from './http';

export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'REVIEW' | 'DONE';
export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH';
export type TaskView = 'MINE' | 'TEAM' | 'ALL';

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
  permissions: { canEdit: boolean; canChangeStatus: boolean; canDelete: boolean };
};

export type TaskComment = {
  id: string;
  content: string;
  createdAt: string;
  author: string;
};

export type Assignee = { id: string; fullName: string; employeeCode: string };

export type TaskInput = {
  title: string;
  description: string | null;
  priority: TaskPriority;
  dueDate: string | null;
  assigneeId: string | null;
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
  return apiFetch<{ task: Task; comments: TaskComment[] }>(`/tasks/${id}`, { signal });
}

export async function listAssignees(): Promise<Assignee[]> {
  const data = await apiFetch<{ assignees: Assignee[] }>('/tasks/assignees');
  return data.assignees;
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