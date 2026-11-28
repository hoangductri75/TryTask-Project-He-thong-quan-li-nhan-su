import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import { createTask, listAssignees, updateTask } from '../api/tasks';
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

  const closeDialog = () => dialogRef.current?.close();

  // Khi sửa, luôn giữ người đang được giao trong danh sách dù họ không còn nằm trong phạm vi bạn giao được
  const options: Assignee[] = [...(assignees ?? [])];
  if (task?.assignee && !options.some((a) => a.id === task.assignee?.id)) {
    options.unshift(task.assignee);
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
    };

    setSaving(true);
    try {
      if (task) {
        await updateTask(task.id, input);
        onSaved('Đã cập nhật công việc.');
      } else {
        await createTask(input);
        onSaved('Đã tạo công việc mới.');
      }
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