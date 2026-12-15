import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { Task, TaskStatus } from '../api/tasks';
import { formatDate } from '../utils/format';
import { isOverdue, priorityLabels, taskStatusLabels } from '../utils/taskLabels';
import PersonLink from './PersonLink';
import './TaskBoard.css';

type Props = {
  tasks: Task[];
  disabled: boolean; // true khi đang gửi một yêu cầu đổi trạng thái
  onOpen: (id: string) => void;
  onMove: (task: Task, status: TaskStatus) => void;
};

const columns: TaskStatus[] = ['TODO', 'IN_PROGRESS', 'REVIEW', 'DONE'];

export default function TaskBoard({ tasks, disabled, onOpen, onMove }: Props) {
  // Cột đang được kéo thẻ ngang qua (để tô sáng)
  const [overColumn, setOverColumn] = useState<TaskStatus | null>(null);
  // Mỗi cột là một ô bấm để mở hoặc thu gọn; cột Hoàn thành thường rất dài nên mặc định thu gọn
  const [collapsed, setCollapsed] = useState<Record<TaskStatus, boolean>>({
    TODO: false,
    IN_PROGRESS: false,
    REVIEW: false,
    DONE: true,
  });

  return (
    <div className="board">
      {columns.map((column) => {
        const items = tasks.filter((t) => t.status === column);
        const isCollapsed = collapsed[column];

        return (
          <section
            key={column}
            className={`board-col ${overColumn === column ? 'board-col--over' : ''}`}
            aria-label={taskStatusLabels[column]}
            onDragOver={(e) => {
              e.preventDefault(); // bắt buộc có dòng này thì cột mới nhận được lệnh thả
              setOverColumn(column);
            }}
            onDragLeave={(e) => {
              // Chỉ bỏ tô sáng khi rời hẳn cột, không phải khi đi qua thẻ con bên trong
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOverColumn(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setOverColumn(null);
              const id = e.dataTransfer.getData('text/plain');
              const task = tasks.find((t) => t.id === id);
              if (task && task.status !== column && task.permissions.canChangeStatus) {
                onMove(task, column);
              }
            }}
          >
            <h3 className="board-col-title">
              <button
                type="button"
                className="board-col-toggle"
                aria-expanded={!isCollapsed}
                onClick={() => setCollapsed((c) => ({ ...c, [column]: !c[column] }))}
              >
                <ChevronDown size={16} aria-hidden="true" className={isCollapsed ? 'board-chevron board-chevron--closed' : 'board-chevron'} />
                <span className="board-col-name">{taskStatusLabels[column]}</span>
                <span className="board-count">{items.length}</span>
              </button>
            </h3>

            {!isCollapsed && items.length === 0 && <div className="board-empty">Không có công việc</div>}

            {!isCollapsed && (
            <div className="board-col-list">
            {items.map((t) => (
              <article
                key={t.id}
                className="board-card"
                draggable={t.permissions.canChangeStatus && !disabled}
                onDragStart={(e) => {
                  e.dataTransfer.setData('text/plain', t.id);
                  e.dataTransfer.effectAllowed = 'move';
                }}
              >
                <button className="link-button board-card-title" onClick={() => onOpen(t.id)}>
                  {t.title}
                </button>

                <div className="board-card-meta">
                  <span className={`task-badge priority--${t.priority.toLowerCase()}`}>
                    {priorityLabels[t.priority]}
                  </span>
                  {t.dueDate && (
                    <span className={isOverdue(t.dueDate, t.status) ? 'due-overdue' : 'cell-sub'}>
                      {formatDate(t.dueDate)}
                    </span>
                  )}
                </div>

                <div className="cell-sub">{t.assignee ? <PersonLink id={t.assignee.id}>{t.assignee.fullName}</PersonLink> : 'Chưa giao'}</div>

              </article>
            ))}
            </div>
            )}
          </section>
        );
      })}
    </div>
  );
}