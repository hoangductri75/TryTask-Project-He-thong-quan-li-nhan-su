import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Plus, Search } from 'lucide-react';
import { isAbortError } from '../api/http';
import { changeTaskStatus, listTasks } from '../api/tasks';
import type { Task, TaskStatus, TaskView } from '../api/tasks';
import { useOrg } from '../org/useOrg';
import TaskBoard from '../components/TaskBoard';
import TaskDetailModal from '../components/TaskDetailModal';
import TaskFormModal from '../components/TaskFormModal';
import { formatDate } from '../utils/format';
import { approvalLabels, isOverdue, priorityLabels, taskErrorText, taskStatusLabels } from '../utils/taskLabels';
import './EmployeesPage.css';
import PersonLink from '../components/PersonLink';
import './TasksPage.css';

type Mode = 'list' | 'board';
type Loaded = { key: string; tasks: Task[]; error: string | null };

export default function TasksPage() {
  const { current } = useOrg();
  const perms = current?.permissions ?? [];

  // Hộp chi tiết mở theo địa chỉ ?open=<id>, nên bấm vào thông báo cũng mở được công việc
  const [searchParams, setSearchParams] = useSearchParams();
  const openId = searchParams.get('open');

  const [mode, setMode] = useState<Mode>('list');
  const [view, setView] = useState<TaskView>('MINE');
  const [status, setStatus] = useState<TaskStatus | ''>('');
  const [search, setSearch] = useState('');
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<Loaded | null>(null);
  const [form, setForm] = useState<{ task: Task | null } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [moveError, setMoveError] = useState<string | null>(null);

  // Dạng bảng cột luôn hiện đủ 4 trạng thái nên không áp dụng bộ lọc trạng thái
  const effectiveStatus: TaskStatus | '' = mode === 'board' ? '' : status;
  const key = `${view}|${effectiveStatus}|${reload}`;
  const loading = result?.key !== key;

  useEffect(() => {
    const controller = new AbortController();

    listTasks(view, effectiveStatus || undefined, controller.signal)
      .then((tasks) => setResult({ key, tasks, error: null }))
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setResult({ key, tasks: [], error: taskErrorText(err) });
      });

    return () => controller.abort();
  }, [key, view, effectiveStatus]);

  // Thông báo thành công tự tắt sau 4 giây
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  const tasks = result?.tasks ?? [];
  const keyword = search.trim().toLowerCase();
  const visible =
    keyword === ''
      ? tasks
      : tasks.filter(
          (t) =>
            t.title.toLowerCase().includes(keyword) ||
            (t.assignee?.fullName.toLowerCase().includes(keyword) ?? false),
        );
  const errorMessage = !loading ? (result?.error ?? null) : null;

  const views: { value: TaskView; label: string }[] = [{ value: 'MINE', label: 'Việc của tôi' }];
  if (perms.includes('tasks.view_team')) views.push({ value: 'TEAM', label: 'Nhóm của tôi' });
  if (perms.includes('tasks.view_all')) views.push({ value: 'ALL', label: 'Tất cả' });
  views.push({ value: 'APPROVAL', label: 'Chờ tôi phê duyệt' });

  const openDetail = (id: string) => setSearchParams({ open: id });
  const closeDetail = () => setSearchParams({}, { replace: true });

  const handleSaved = (message: string) => {
    setForm(null);
    setNotice(message);
    setReload((c) => c + 1);
  };

  // Đổi trạng thái khi kéo thả hoặc chọn ở thẻ; luôn tải lại để thấy kết quả thật từ Backend
  const handleMove = async (task: Task, next: TaskStatus) => {
    if (task.status === next) return;
    setMoving(true);
    setMoveError(null);
    try {
      await changeTaskStatus(task.id, next);
    } catch (err) {
      setMoveError(taskErrorText(err));
    } finally {
      setMoving(false);
      setReload((c) => c + 1);
    }
  };

  const isFiltered = tasks.length === 0 && keyword === '' && status === '';

  return (
    <div>
      <div className="page-header-row">
        <div className="page-header">
          <h1>Công việc</h1>
          <p>Giao việc, theo dõi tiến độ và trao đổi</p>
        </div>
        <button className="btn-primary btn-primary--inline" onClick={() => setForm({ task: null })}>
          <Plus size={16} aria-hidden="true" />
          Tạo công việc
        </button>
      </div>

      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}

      {moveError && (
        <div className="alert-error" role="alert">
          {moveError}
        </div>
      )}

      <div className="tabs" role="tablist" aria-label="Phạm vi công việc">
        {views.map((v) => (
          <button
            key={v.value}
            role="tab"
            aria-selected={view === v.value}
            className={`tab ${view === v.value ? 'tab--active' : ''}`}
            onClick={() => setView(v.value)}
          >
            {v.label}
          </button>
        ))}
      </div>

      <div className="toolbar">
        <div className="search-box">
          <Search size={16} aria-hidden="true" />
          <input
            className="input"
            type="search"
            placeholder="Tìm theo tiêu đề hoặc người thực hiện"
            aria-label="Tìm công việc"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="view-toggle" role="group" aria-label="Kiểu hiển thị">
          <button type="button" className={mode === 'list' ? 'is-active' : ''} aria-pressed={mode === 'list'} onClick={() => setMode('list')}>
            Danh sách
          </button>
          <button type="button" className={mode === 'board' ? 'is-active' : ''} aria-pressed={mode === 'board'} onClick={() => setMode('board')}>
            Bảng
          </button>
        </div>

        {mode === 'list' && (
          <select
            className="select"
            aria-label="Lọc theo trạng thái"
            value={status}
            onChange={(e) => setStatus(e.target.value as TaskStatus | '')}
          >
            <option value="">Mọi trạng thái</option>
            {(Object.keys(taskStatusLabels) as TaskStatus[]).map((s) => (
              <option key={s} value={s}>
                {taskStatusLabels[s]}
              </option>
            ))}
          </select>
        )}
      </div>

      {result === null && <div className="empty-state">Đang tải công việc...</div>}

      {errorMessage && (
        <div className="empty-state empty-state--error" role="alert">
          <h2>Không tải được công việc</h2>
          <p>{errorMessage}</p>
          <button className="btn-outline state-action" onClick={() => setReload((c) => c + 1)}>
            Thử lại
          </button>
        </div>
      )}

      {/* ===== Dạng bảng cột (Kanban) ===== */}
      {!errorMessage && result && mode === 'board' && (
        <div style={{ opacity: loading ? 0.55 : 1 }} aria-busy={loading}>
          <TaskBoard tasks={visible} disabled={moving} onOpen={openDetail} onMove={handleMove} />
          {tasks.length >= 200 && (
            <p className="field-hint">Chỉ hiển thị tối đa 200 công việc mới nhất.</p>
          )}
        </div>
      )}

      {/* ===== Dạng danh sách ===== */}
      {!errorMessage && result && mode === 'list' && visible.length === 0 && !loading && (
        <div className="empty-state">
          <h2>{isFiltered ? 'Chưa có công việc nào' : 'Không tìm thấy công việc phù hợp'}</h2>
          <p>{isFiltered ? 'Bấm "Tạo công việc" để bắt đầu.' : 'Hãy thử đổi từ khóa hoặc bộ lọc.'}</p>
        </div>
      )}

      {!errorMessage && mode === 'list' && visible.length > 0 && (
        <div className={`table-wrap ${loading ? 'is-loading' : ''}`} aria-busy={loading}>
          <table className="table">
            <thead>
              <tr>
                <th>Công việc</th>
                <th>Người thực hiện</th>
                <th>Hạn chót</th>
                <th>Ưu tiên</th>
                <th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((t) => (
                <tr key={t.id}>
                  <td>
                    <button className="link-button" onClick={() => openDetail(t.id)}>
                      {t.title}
                    </button>
                    <div className="cell-sub">
                      Người tạo: {t.creator.name}
                      {t.approver && (
                        <>
                          {' · '}Phê duyệt: <PersonLink id={t.approver.id}>{t.approver.fullName}</PersonLink>{' '}
                          <span className={`task-badge approval--${t.approvalStatus.toLowerCase()}`}>
                            {approvalLabels[t.approvalStatus]}
                          </span>
                        </>
                      )}
                    </div>
                  </td>
                  <td>{t.assignee ? <PersonLink id={t.assignee.id}>{t.assignee.fullName}</PersonLink> : '—'}</td>
                  <td className={isOverdue(t.dueDate, t.status) ? 'due-overdue' : undefined}>
                    {formatDate(t.dueDate)}
                  </td>
                  <td>
                    <span className={`task-badge priority--${t.priority.toLowerCase()}`}>
                      {priorityLabels[t.priority]}
                    </span>
                  </td>
                  <td>
                    <span className={`task-badge task-status--${t.status.toLowerCase()}`}>
                      {taskStatusLabels[t.status]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {openId && (
        <TaskDetailModal
          taskId={openId}
          onClose={closeDetail}
          onEdit={(task) => {
            closeDetail();
            setForm({ task });
          }}
          onChanged={(message) => {
            if (message) setNotice(message);
            setReload((c) => c + 1);
          }}
        />
      )}

      {form && <TaskFormModal task={form.task} onClose={() => setForm(null)} onSaved={handleSaved} />}
    </div>
  );
}