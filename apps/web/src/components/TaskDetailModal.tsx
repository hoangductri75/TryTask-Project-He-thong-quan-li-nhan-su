import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import { isAbortError } from '../api/http';
import { addComment, changeTaskStatus, deleteTask, getTask } from '../api/tasks';
import type { Task, TaskComment, TaskStatus } from '../api/tasks';
import { formatDate } from '../utils/format';
import {
  isOverdue,
  priorityLabels,
  taskErrorText,
  taskStatusLabels,
} from '../utils/taskLabels';
import './EmployeeFormModal.css';
import '../pages/TasksPage.css';

type Props = {
  taskId: string;
  onClose: () => void;
  onEdit: (task: Task) => void;
  onChanged: (message: string | null) => void; // báo trang danh sách tải lại
};

type Loaded = { key: string; task: Task | null; comments: TaskComment[]; error: string | null };

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false });
}

export default function TaskDetailModal({ taskId, onClose, onEdit, onChanged }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<Loaded | null>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const key = `${taskId}|${reload}`;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    getTask(taskId, controller.signal)
      .then(({ task, comments }) => setResult({ key, task, comments, error: null }))
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setResult({ key, task: null, comments: [], error: taskErrorText(err) });
      });

    return () => controller.abort();
  }, [key, taskId]);

  const closeDialog = () => dialogRef.current?.close();

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setActionError(null);
    try {
      await action();
    } catch (err) {
      setActionError(taskErrorText(err));
    } finally {
      setBusy(false);
    }
  };

  const handleStatus = (status: TaskStatus) =>
    run(async () => {
      await changeTaskStatus(taskId, status);
      setReload((c) => c + 1);
      onChanged(null);
    });

  const handleComment = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const content = comment.trim();
    if (content === '') return;
    void run(async () => {
      await addComment(taskId, content);
      setComment('');
      setReload((c) => c + 1);
    });
  };

  const handleDelete = () => {
    if (!window.confirm('Xóa công việc này? Các bình luận cũng sẽ bị xóa.')) return;
    void run(async () => {
      await deleteTask(taskId);
      onChanged('Đã xóa công việc.');
      closeDialog();
    });
  };

  const task = result?.task ?? null;
  const comments = result?.comments ?? [];

  return (
    <dialog
      ref={dialogRef}
      className="modal modal--wide"
      aria-labelledby="task-detail-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) closeDialog();
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <h2 id="task-detail-title">{task ? task.title : 'Chi tiết công việc'}</h2>
          <button type="button" className="icon-btn" aria-label="Đóng" onClick={closeDialog}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {result === null && <p>Đang tải...</p>}

          {result?.error && (
            <div className="alert-error" role="alert">
              {result.error}
            </div>
          )}

          {actionError && (
            <div className="alert-error" role="alert">
              {actionError}
            </div>
          )}

          {task && (
            <>
              <dl className="task-meta">
                <div>
                  <dt>Trạng thái</dt>
                  <dd>
                    <span className={`task-badge task-status--${task.status.toLowerCase()}`}>
                      {taskStatusLabels[task.status]}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>Ưu tiên</dt>
                  <dd>
                    <span className={`task-badge priority--${task.priority.toLowerCase()}`}>
                      {priorityLabels[task.priority]}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>Hạn chót</dt>
                  <dd className={isOverdue(task.dueDate, task.status) ? 'due-overdue' : undefined}>
                    {formatDate(task.dueDate)}
                    {isOverdue(task.dueDate, task.status) && ' (quá hạn)'}
                  </dd>
                </div>
                <div>
                  <dt>Người thực hiện</dt>
                  <dd>{task.assignee ? task.assignee.fullName : 'Chưa giao'}</dd>
                </div>
                <div>
                  <dt>Người tạo</dt>
                  <dd>{task.creator.name}</dd>
                </div>
                <div>
                  <dt>Hoàn thành lúc</dt>
                  <dd>{task.completedAt ? formatDateTime(task.completedAt) : '—'}</dd>
                </div>
              </dl>

              {task.description && <p className="task-desc">{task.description}</p>}

              <div className="task-actions">
                {task.permissions.canChangeStatus && (
                  <>
                    <label htmlFor="task-status-select">Đổi trạng thái:</label>
                    <select
                      id="task-status-select"
                      className="select"
                      value={task.status}
                      onChange={(e) => handleStatus(e.target.value as TaskStatus)}
                      disabled={busy}
                    >
                      {(Object.keys(taskStatusLabels) as TaskStatus[]).map((s) => (
                        <option key={s} value={s}>
                          {taskStatusLabels[s]}
                        </option>
                      ))}
                    </select>
                  </>
                )}
                {task.permissions.canEdit && (
                  <button className="btn-outline" onClick={() => onEdit(task)} disabled={busy}>
                    Sửa
                  </button>
                )}
                {task.permissions.canDelete && (
                  <button className="btn-outline btn-danger" onClick={handleDelete} disabled={busy}>
                    Xóa
                  </button>
                )}
              </div>

              <h3 className="comments-title">Bình luận ({comments.length})</h3>

              {comments.length === 0 && <p className="field-hint">Chưa có bình luận nào.</p>}

              {comments.map((c) => (
                <div key={c.id} className="comment">
                  <div className="comment-head">
                    <strong>{c.author}</strong> · {formatDateTime(c.createdAt)}
                  </div>
                  <div className="comment-body">{c.content}</div>
                </div>
              ))}

              <form className="comment-form" onSubmit={handleComment}>
                <textarea
                  aria-label="Nội dung bình luận"
                  placeholder="Viết bình luận..."
                  value={comment}
                  maxLength={1000}
                  onChange={(e) => setComment(e.target.value)}
                  disabled={busy}
                />
                <button type="submit" className="btn-primary" disabled={busy || comment.trim() === ''}>
                  Gửi bình luận
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}