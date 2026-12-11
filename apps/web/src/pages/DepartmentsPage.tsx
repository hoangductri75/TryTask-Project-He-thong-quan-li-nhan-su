import { useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { listDepartments, listPositions } from '../api/lookups';
import type { DepartmentOption, PositionOption } from '../api/lookups';
import { deleteDepartment, deletePosition } from '../api/organization';
import { useOrg } from '../org/useOrg';
import DepartmentFormModal from '../components/DepartmentFormModal';
import PositionFormModal from '../components/PositionFormModal';
import { orgErrorText } from '../utils/orgErrors';
import './DepartmentsPage.css';

type Tab = 'departments' | 'positions';

// Kết quả của một lần tải, gắn kèm "key" để biết nó thuộc yêu cầu nào
type Loaded = {
  key: string;
  departments: DepartmentOption[];
  positions: PositionOption[];
  error: string | null;
};

type Row = DepartmentOption & { depth: number };

// Biến danh sách phẳng thành danh sách theo thứ tự cây, kèm độ sâu để thụt đầu dòng
function flattenTree(list: DepartmentOption[]): Row[] {
  const children = new Map<string | null, DepartmentOption[]>();
  for (const d of list) {
    const siblings = children.get(d.parentId) ?? [];
    siblings.push(d);
    children.set(d.parentId, siblings);
  }

  const rows: Row[] = [];
  const visit = (parentId: string | null, depth: number) => {
    for (const d of children.get(parentId) ?? []) {
      rows.push({ ...d, depth });
      visit(d.id, depth + 1);
    }
  };
  visit(null, 0);
  return rows;
}

export default function DepartmentsPage() {
  const { current: org, loading: orgLoading } = useOrg();
  const canManage = org?.permissions.includes('departments.manage') ?? false;

  const [tab, setTab] = useState<Tab>('departments');
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<Loaded | null>(null);
  const [deptModal, setDeptModal] = useState<{ department: DepartmentOption | null } | null>(null);
  const [posModal, setPosModal] = useState<{ position: PositionOption | null } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const orgId = org?.id ?? null;
  const key = `${orgId}|${reload}`;
  const loading = result?.key !== key;

  useEffect(() => {
    if (orgLoading || !orgId) return;
    let cancelled = false;

    Promise.all([listDepartments(), listPositions()])
      .then(([departments, positions]) => {
        if (!cancelled) setResult({ key, departments, positions, error: null });
      })
      .catch((err: unknown) => {
        if (!cancelled) setResult({ key, departments: [], positions: [], error: orgErrorText(err) });
      });

    return () => {
      cancelled = true;
    };
  }, [key, orgLoading, orgId]);

  // Thông báo thành công tự tắt sau 4 giây
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  const departments = result?.departments ?? [];
  const positions = result?.positions ?? [];
  const rows = flattenTree(departments);
  const errorMessage = !loading ? (result?.error ?? null) : null;

  const handleSaved = (message: string) => {
    setDeptModal(null);
    setPosModal(null);
    setNotice(message);
    setReload((c) => c + 1);
  };

  const removeDepartment = async (d: DepartmentOption) => {
    if (!window.confirm(`Xóa phòng ban "${d.name}"?`)) return;
    setBusyId(d.id);
    setActionError(null);
    try {
      await deleteDepartment(d.id);
      setNotice('Đã xóa phòng ban.');
    } catch (err) {
      setActionError(orgErrorText(err));
    } finally {
      setBusyId(null);
      setReload((c) => c + 1);
    }
  };

  const removePosition = async (p: PositionOption) => {
    if (!window.confirm(`Xóa chức vụ "${p.title}"?`)) return;
    setBusyId(p.id);
    setActionError(null);
    try {
      await deletePosition(p.id);
      setNotice('Đã xóa chức vụ.');
    } catch (err) {
      setActionError(orgErrorText(err));
    } finally {
      setBusyId(null);
      setReload((c) => c + 1);
    }
  };

  return (
    <div>
      <div className="page-header-row">
        <div className="page-header">
          <h1>Phòng ban và chức vụ</h1>
          <p>Cơ cấu tổ chức của công ty</p>
        </div>

        {canManage && (
          <button
            className="btn-primary btn-primary--inline"
            disabled={result === null}
            onClick={() =>
              tab === 'departments' ? setDeptModal({ department: null }) : setPosModal({ position: null })
            }
          >
            <Plus size={16} aria-hidden="true" />
            {tab === 'departments' ? 'Thêm phòng ban' : 'Thêm chức vụ'}
          </button>
        )}
      </div>

      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}

      {actionError && (
        <div className="alert-error" role="alert">
          {actionError}
        </div>
      )}

      <div className="tabs" role="tablist">
        <button
          role="tab"
          aria-selected={tab === 'departments'}
          className={`tab ${tab === 'departments' ? 'tab--active' : ''}`}
          onClick={() => setTab('departments')}
        >
          Phòng ban
        </button>
        <button
          role="tab"
          aria-selected={tab === 'positions'}
          className={`tab ${tab === 'positions' ? 'tab--active' : ''}`}
          onClick={() => setTab('positions')}
        >
          Chức vụ
        </button>
      </div>

      {result === null && <div className="empty-state">Đang tải...</div>}

      {errorMessage && (
        <div className="empty-state empty-state--error" role="alert">
          <h2>Không tải được dữ liệu</h2>
          <p>{errorMessage}</p>
          <button className="btn-outline state-action" onClick={() => setReload((c) => c + 1)}>
            Thử lại
          </button>
        </div>
      )}

      {/* ===== Thẻ Phòng ban ===== */}
      {!errorMessage && result && tab === 'departments' && (
        <>
          {rows.length === 0 ? (
            <div className="empty-state">
              <h2>Chưa có phòng ban nào</h2>
              {canManage && <p>Bấm "Thêm phòng ban" để tạo phòng ban đầu tiên.</p>}
            </div>
          ) : (
            <div className={`table-wrap ${loading ? 'is-loading' : ''}`} aria-busy={loading}>
              <table className="table table--narrow">
                <thead>
                  <tr>
                    <th>Phòng ban</th>
                    <th>Mô tả</th>
                    <th>Nhân viên</th>
                    {canManage && (
                      <th>
                        <span className="sr-only">Thao tác</span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((d) => {
                    const hasChildren = departments.some((x) => x.parentId === d.id);
                    const blocked = d.employeeCount > 0 || hasChildren;
                    return (
                      <tr key={d.id}>
                        <td>
                          <div className="tree-name" style={{ paddingLeft: d.depth * 24 }}>
                            {d.depth > 0 && <span className="tree-branch">└</span>}
                            <span className="cell-name">{d.name}</span>
                          </div>
                        </td>
                        <td className="cell-wrap">{d.description ?? '—'}</td>
                        <td>{d.employeeCount}</td>
                        {canManage && (
                          <td>
                            <div className="row-actions">
                              <button
                                className="icon-btn"
                                title="Sửa"
                                aria-label={`Sửa ${d.name}`}
                                onClick={() => setDeptModal({ department: d })}
                              >
                                <Pencil size={16} />
                              </button>
                              <button
                                className="icon-btn"
                                title={blocked ? 'Còn nhân viên hoặc phòng ban con' : 'Xóa'}
                                aria-label={`Xóa ${d.name}`}
                                disabled={blocked || busyId === d.id}
                                onClick={() => removeDepartment(d)}
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* ===== Thẻ Chức vụ ===== */}
      {!errorMessage && result && tab === 'positions' && (
        <>
          {positions.length === 0 ? (
            <div className="empty-state">
              <h2>Chưa có chức vụ nào</h2>
              {canManage && <p>Bấm "Thêm chức vụ" để tạo chức vụ đầu tiên.</p>}
            </div>
          ) : (
            <div className={`table-wrap ${loading ? 'is-loading' : ''}`} aria-busy={loading}>
              <table className="table table--narrow">
                <thead>
                  <tr>
                    <th>Chức vụ</th>
                    <th>Mô tả</th>
                    <th>Nhân viên</th>
                    {canManage && (
                      <th>
                        <span className="sr-only">Thao tác</span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {positions.map((p) => (
                    <tr key={p.id}>
                      <td className="cell-name">{p.title}</td>
                      <td className="cell-wrap">{p.description ?? '—'}</td>
                      <td>{p.employeeCount}</td>
                      {canManage && (
                        <td>
                          <div className="row-actions">
                            <button
                              className="icon-btn"
                              title="Sửa"
                              aria-label={`Sửa ${p.title}`}
                              onClick={() => setPosModal({ position: p })}
                            >
                              <Pencil size={16} />
                            </button>
                            <button
                              className="icon-btn"
                              title={p.employeeCount > 0 ? 'Đang có nhân viên' : 'Xóa'}
                              aria-label={`Xóa ${p.title}`}
                              disabled={p.employeeCount > 0 || busyId === p.id}
                              onClick={() => removePosition(p)}
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {deptModal && (
        <DepartmentFormModal
          department={deptModal.department}
          departments={departments}
          onClose={() => setDeptModal(null)}
          onSaved={handleSaved}
        />
      )}

      {posModal && (
        <PositionFormModal
          position={posModal.position}
          onClose={() => setPosModal(null)}
          onSaved={handleSaved}
        />
      )}
    </div>
  );
}