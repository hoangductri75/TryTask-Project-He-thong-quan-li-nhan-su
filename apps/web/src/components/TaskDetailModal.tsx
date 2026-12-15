import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { FileText, Paperclip, X } from 'lucide-react';
import { isAbortError } from '../api/http';
import {
  addComment,
  changeTaskStatus,
  decideApproval,
  deleteTask,
  deleteTaskFile,
  downloadTaskFile,
  getTask,
  uploadTaskFile,
} from '../api/tasks';
import type { Task, TaskAttachment, TaskComment, TaskStatus } from '../api/tasks';
import { formatDate } from '../utils/format';
import {
  approvalLabels,
  isOverdue,
  priorityLabels,
  taskErrorText,
  taskStatusLabels,
} from '../utils/taskLabels';
import './EmployeeFormModal.css';
import PersonLink from './PersonLink';
import '../pages/TasksPage.css';

type Props = {
  taskId: string;
  onClose: () => void;
  onEdit: (task: Task) => void;
  onChanged: (message: string | null) => void; // báo trang danh sách tải lại
};

type Loaded = { key: string; task: Task | null; comments: TaskComment[]; attachments: TaskAttachment[]; error: string | null };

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
  const [decisionNote, setDecisionNote] = useState('');

  const key = `${taskId}|${reload}`;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    getTask(taskId, controller.signal)
      .then(({ task, comments, attachments }) => setResult({ key, task, comments, attachments, error: null }))
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setResult({ key, task: null, comments: [], attachments: [], error: taskErrorText(err) });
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

  const handleDecision = (decision: 'APPROVED' | 'REJECTED') =>
    run(async () => {
      await decideApproval(taskId, decision, decisionNote.trim() || undefined);
      setDecisionNote('');
      setReload((c) => c + 1);
      onChanged(decision === 'APPROVED' ? 'Đã phê duyệt công việc.' : 'Đã từ chối công việc.');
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
  const attachments = result?.attachments ?? [];

  const handleUpload = (file: File | undefined) => {
    if (!file) return;
    void run(async () => {
      await uploadTaskFile(taskId, file);
      setReload((c) => c + 1);
    });
  };

  const handleRemoveFile = (id: string) =>
    run(async () => {
      await deleteTaskFile(id);
      setReload((c) => c + 1);
    });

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
                  <dd>{task.assignee ? <PersonLink id={task.assignee.id}>{task.assignee.fullName}</PersonLink> : 'Chưa giao'}</dd>
                </div>
                {task.approver && (
                  <div>
                    <dt>Người phê duyệt</dt>
                    <dd>
                      <PersonLink id={task.approver.id}>{task.approver.fullName}</PersonLink>{' '}
                      <span className={`task-badge approval--${task.approvalStatus.toLowerCase()}`}>
                        {approvalLabels[task.approvalStatus]}
                      </span>
                    </dd>
                  </div>
                )}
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

              {task.approvalNote && task.approvalStatus !== 'PENDING' && (
                <p className="field-hint">Ý kiến người phê duyệt: {task.approvalNote}</p>
              )}

              {task.permissions.canDecide && (
                <div className="approval-box">
                  <strong>Công việc này đang chờ bạn phê duyệt</strong>
                  <textarea
                    aria-label="Ý kiến phê duyệt"
                    placeholder="Ý kiến (không bắt buộc)"
                    value={decisionNote}
                    maxLength={500}
                    onChange={(e) => setDecisionNote(e.target.value)}
                    disabled={busy}
                  />
                  <div className="approval-actions">
                    <button className="btn-primary btn-primary--inline" onClick={() => void handleDecision('APPROVED')} disabled={busy}>
                      Đồng ý
                    </button>
                    <button className="btn-outline btn-outline--danger" onClick={() => void handleDecision('REJECTED')} disabled={busy}>
                      Từ chối
                    </button>
                  </div>
                </div>
              )}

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

              <h3 className="comments-title">Tài liệu đính kèm ({attachments.length})</h3>
              {attachments.length === 0 && <p className="field-hint">Chưa có tài liệu nào.</p>}
              <ul className="task-file-list">
                {attachments.map((a) => (
                  <li key={a.id}>
                    <FileText size={16} aria-hidden="true" />
                    <button type="button" className="link-button" onClick={() => void run(() => downloadTaskFile(a))}>
                      {a.name}
                    </button>
                    <small>{Math.max(1, Math.round(a.size / 1024))} KB</small>
                    {a.canDelete && (
                      <button type="button" aria-label={`Xóa ${a.name}`} onClick={() => void handleRemoveFile(a.id)} disabled={busy}>
                        <X size={14} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              <label className="task-file-pick">
                <Paperclip size={16} aria-hidden="true" /> Thêm tài liệu
                <input
                  type="file"
                  hidden
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,image/*,video/*"
                  disabled={busy}
                  onChange={(e) => {
                    handleUpload(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>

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