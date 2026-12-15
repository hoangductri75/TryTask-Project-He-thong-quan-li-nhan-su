import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Paperclip, X } from 'lucide-react';
import { createTask, listApprovers, listAssignees, updateTask, uploadTaskFile } from '../api/tasks';
import type { Assignee, Task, TaskInput, TaskPriority } from '../api/tasks';
import { priorityLabels, taskErrorText, todayVN } from '../utils/taskLabels';
import './EmployeeFormModal.css';

type Props = {
  task: Task | null; // null = tạo mới, có giá trị = sửa
  onClose: () => void;
  onSaved: (message: string) => void;
};

export default function TaskFormModal({ task, onClose, onSaved }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState(task?.title ?? '');
  const [description, setDescription] = useState(task?.description ?? '');
  const [priority, setPriority] = useState<TaskPriority>(task?.priority ?? 'MEDIUM');
  const [dueDate, setDueDate] = useState(task?.dueDate ?? '');
  const [assigneeId, setAssigneeId] = useState(task?.assignee?.id ?? '');
  const [assignees, setAssignees] = useState<Assignee[] | null>(null);
  const [approverId, setApproverId] = useState(task?.approver?.id ?? '');
  const [approvers, setApprovers] = useState<Assignee[] | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [dueError, setDueError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const isEdit = task !== null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  // Nạp danh sách người có thể được giao việc (theo quyền của người đang đăng nhập)
  useEffect(() => {
    let cancelled = false;

    listAssignees()
      .then((list) => {
        if (!cancelled) setAssignees(list);
      })
      .catch(() => {
        if (!cancelled) setAssignees([]);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Danh sách cấp trên có thể chọn làm người phê duyệt
  useEffect(() => {
    let cancelled = false;
    listApprovers()
      .then((list) => {
        if (!cancelled) setApprovers(list);
      })
      .catch(() => {
        if (!cancelled) setApprovers([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const closeDialog = () => dialogRef.current?.close();

  // Khi sửa, luôn giữ người đang được giao trong danh sách dù họ không còn nằm trong phạm vi bạn giao được
  const options: Assignee[] = [...(assignees ?? [])];
  if (task?.assignee && !options.some((a) => a.id === task.assignee?.id)) {
    options.unshift(task.assignee);
  }

  const approverOptions: Assignee[] = [...(approvers ?? [])];
  if (task?.approver && !approverOptions.some((a) => a.id === task.approver?.id)) {
    approverOptions.unshift(task.approver);
  }

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    let invalid = false;
    if (title.trim() === '') {
      setTitleError('Vui lòng nhập tiêu đề công việc.');
      invalid = true;
    }
    if (dueDate !== '' && dueDate < todayVN() && dueDate !== task?.dueDate) {
      setDueError('Hạn chót không thể ở trong quá khứ.');
      invalid = true;
    }
    if (invalid) return;

    const input: TaskInput = {
      title: title.trim(),
      description: description.trim() === '' ? null : description.trim(),
      priority,
      dueDate: dueDate === '' ? null : dueDate,
      assigneeId: assigneeId === '' ? null : assigneeId,
      approverId: approverId === '' ? null : approverId,
    };

    setSaving(true);
    try {
      const saved = task ? (await updateTask(task.id, input)).task : (await createTask(input)).task;
      const failed: string[] = [];
      for (const f of approverId === '' ? [] : files) {
        try {
          await uploadTaskFile(saved.id, f);
        } catch {
          failed.push(f.name);
        }
      }
      const base = task ? 'Đã cập nhật công việc.' : 'Đã tạo công việc mới.';
      onSaved(failed.length > 0 ? `${base} Không gửi được tệp: ${failed.join(', ')}.` : base);
    } catch (err) {
      setError(taskErrorText(err));
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="modal"
      aria-labelledby="task-form-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) closeDialog();
      }}
    >
      <form className="modal-card" onSubmit={handleSubmit} noValidate>
        <div className="modal-header">
          <h2 id="task-form-title">{isEdit ? 'Sửa công việc' : 'Tạo công việc'}</h2>
          <button type="button" className="icon-btn" aria-label="Đóng" onClick={closeDialog}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {error && (
            <div className="alert-error" role="alert">
              {error}
            </div>
          )}

          <div className="form-grid">
            <div className="field field--full">
              <label htmlFor="task-title">
                Tiêu đề <span className="req">*</span>
              </label>
              <input
                id="task-title"
                className="input"
                value={title}
                maxLength={200}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setTitleError(null);
                }}
                aria-invalid={titleError ? true : undefined}
                disabled={saving}
              />
              {titleError && (
                <div className="field-error" role="alert">
                  {titleError}
                </div>
              )}
            </div>

            <div className="field">
              <label htmlFor="task-assignee">Người thực hiện</label>
              <select
                id="task-assignee"
                className="select"
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                disabled={saving}
              >
                <option value="">Chưa giao</option>
                {options.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.fullName} ({a.employeeCode})
                  </option>
                ))}
              </select>
              {assignees === null && <div className="field-hint">Đang tải danh sách...</div>}
            </div>

            <div className="field">
              <label htmlFor="task-approver">Người phê duyệt</label>
              <select
                id="task-approver"
                className="select"
                value={approverId}
                onChange={(e) => setApproverId(e.target.value)}
                disabled={saving}
              >
                <option value="">Không cần phê duyệt</option>
                {approverOptions.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.fullName} ({a.employeeCode})
                  </option>
                ))}
              </select>
              {approvers === null && <div className="field-hint">Đang tải danh sách...</div>}
            </div>

            <div className="field">
              <label htmlFor="task-priority">Ưu tiên</label>
              <select
                id="task-priority"
                className="select"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                disabled={saving}
              >
                {(Object.keys(priorityLabels) as TaskPriority[]).map((p) => (
                  <option key={p} value={p}>
                    {priorityLabels[p]}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="task-due">Hạn chót</label>
              <input
                id="task-due"
                className="input"
                type="date"
                value={dueDate}
                onChange={(e) => {
                  setDueDate(e.target.value);
                  setDueError(null);
                }}
                aria-invalid={dueError ? true : undefined}
                disabled={saving}
              />
              {dueError && (
                <div className="field-error" role="alert">
                  {dueError}
                </div>
              )}
            </div>

            {approverId !== '' && (
              <div className="field field--full">
                <label htmlFor="task-files">Tài liệu gửi kèm</label>
                <label className="task-file-pick" htmlFor="task-files">
                  <Paperclip size={16} aria-hidden="true" /> Chọn tệp
                </label>
                <input
                  id="task-files"
                  type="file"
                  multiple
                  hidden
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,image/*,video/*"
                  disabled={saving}
                  onChange={(e) => {
                    const picked = Array.from(e.target.files ?? []);
                    setFiles((prev) => [...prev, ...picked].slice(0, 10));
                    e.target.value = '';
                  }}
                />
                {files.length > 0 && (
                  <ul className="task-file-list">
                    {files.map((f, i) => (
                      <li key={`${f.name}-${i}`}>
                        <span>{f.name}</span>
                        <button type="button" aria-label={`Bỏ ${f.name}`} onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}>
                          <X size={14} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="field field--full">
              <label htmlFor="task-desc">Mô tả</label>
              <textarea
                id="task-desc"
                value={description}
                maxLength={2000}
                onChange={(e) => setDescription(e.target.value)}
                disabled={saving}
              />
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-outline" onClick={closeDialog} disabled={saving}>
            Hủy
          </button>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Đang lưu...' : 'Lưu'}
          </button>
        </div>
      </form>
    </dialog>
  );
}