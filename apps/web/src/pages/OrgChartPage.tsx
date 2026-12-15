import { useSearchParams } from 'react-router';
import { useEffect, useState } from 'react';
import PersonModal from '../components/PersonModal';
import { ApiError, isAbortError } from '../api/http';
import { getOrgChart } from '../api/org';
import type { OrgEmployee } from '../api/org';
import './OrgChartPage.css';

type Mode = 'default' | 'open' | 'closed';
type Loaded = { key: string; employees: OrgEmployee[]; error: string | null };
type TreeNode = { employee: OrgEmployee; children: TreeNode[] };

// Dựng cây từ danh sách phẳng: người không có quản lý (hoặc quản lý đã nghỉ việc) nằm ở cấp trên cùng
function buildTree(employees: OrgEmployee[]): TreeNode[] {
  const nodes = new Map<string, TreeNode>();
  for (const e of employees) {
    nodes.set(e.id, { employee: e, children: [] });
  }

  const roots: TreeNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.employee.managerId ? nodes.get(node.employee.managerId) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}

function NodeView({
  node,
  depth,
  mode,
  onView,
}: {
  node: TreeNode;
  depth: number;
  mode: Mode;
  onView: (id: string) => void;
}) {
  const { employee, children } = node;

  const card = (
    <span className="org-card">
      <span className="org-avatar" aria-hidden="true">
        {employee.fullName.charAt(0).toUpperCase()}
      </span>
      <span>
        <button
          type="button"
          className="org-name org-name--link"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onView(employee.id);
          }}
        >
          {employee.fullName}
        </button>
        <span className="org-sub">
          {[employee.position, employee.department].filter(Boolean).join(' · ') ||
            employee.employeeCode}
        </span>
      </span>
    </span>
  );

  // Người không có cấp dưới: chỉ hiện thẻ
  if (children.length === 0) {
    return <li className="org-node">{card}</li>;
  }

  // Mặc định mở hai cấp đầu; hai nút ở trên cùng cho phép mở hoặc thu gọn tất cả
  const open = mode === 'open' || (mode === 'default' && depth < 2);

  return (
    <li className="org-node">
      <details open={open}>
        <summary>
          {card}
          <span className="org-toggle">{children.length} cấp dưới</span>
        </summary>
        <ul className="org-children">
          {children.map((child) => (
            <NodeView key={child.employee.id} node={child} depth={depth + 1} mode={mode} onView={onView} />
          ))}
        </ul>
      </details>
    </li>
  );
}

export default function OrgChartPage() {
  const [reload, setReload] = useState(0);
  const [mode, setMode] = useState<Mode>('default');
  const [searchParams, setSearchParams] = useSearchParams();
  // Liên kết chia sẻ hồ sơ: /org-chart?person=<id> mở sẵn hồ sơ người đó
  const [viewId, setViewIdState] = useState<string | null>(searchParams.get('person'));
  const setViewId = (id: string | null) => {
    setViewIdState(id);
    if (id === null && searchParams.has('person')) setSearchParams({}, { replace: true });
  };
  const [result, setResult] = useState<Loaded | null>(null);

  const key = String(reload);
  const loading = result?.key !== key;

  useEffect(() => {
    const controller = new AbortController();

    getOrgChart(controller.signal)
      .then((employees) => setResult({ key, employees, error: null }))
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        const message = err instanceof ApiError ? err.message : 'Đã xảy ra lỗi không xác định.';
        setResult({ key, employees: [], error: message });
      });

    return () => controller.abort();
  }, [key]);

  const employees = result?.employees ?? [];
  const roots = buildTree(employees);
  const errorMessage = !loading ? (result?.error ?? null) : null;

  return (
    <div>
      <div className="page-header">
        <h1>Sơ đồ tổ chức</h1>
        <p>Cấu trúc quản lý trực tiếp của công ty</p>
      </div>

      {result === null && <div className="empty-state">Đang tải sơ đồ...</div>}

      {errorMessage && (
        <div className="empty-state empty-state--error" role="alert">
          <h2>Không tải được sơ đồ</h2>
          <p>{errorMessage}</p>
          <button className="btn-outline state-action" onClick={() => setReload((c) => c + 1)}>
            Thử lại
          </button>
        </div>
      )}

      {!errorMessage && result && employees.length === 0 && (
        <div className="empty-state">
          <h2>Chưa có nhân viên nào</h2>
          <p>Sơ đồ sẽ hiển thị khi có hồ sơ nhân viên.</p>
        </div>
      )}

      {!errorMessage && employees.length > 0 && (
        <>
          <div className="org-toolbar">
            <button className="btn-outline" onClick={() => setMode('open')}>
              Mở rộng tất cả
            </button>
            <button className="btn-outline" onClick={() => setMode('closed')}>
              Thu gọn tất cả
            </button>
            <button className="btn-outline" onClick={() => setMode('default')}>
              Mặc định
            </button>
          </div>

          <p className="field-hint">
            Nhân viên chưa có quản lý trực tiếp nằm ở cấp trên cùng. Gán quản lý trong form
            Sửa nhân viên.
          </p>

          {/* key={mode}: đổi chế độ thì vẽ lại cây để áp dụng mở hoặc thu gọn */}
          <ul className="org-tree" key={mode}>
            {roots.map((node) => (
              <NodeView key={node.employee.id} node={node} depth={0} mode={mode} onView={setViewId} />
            ))}
          </ul>
        </>
      )}

      {viewId && <PersonModal personId={viewId} onClose={() => setViewId(null)} />}
    </div>
  );
}