import { useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { isAbortError } from '../api/http';
import {
  changeMemberRole,
  deleteRole,
  listMembers,
  listPermissions,
  listRoles,
  removeMember,
  renameOrg,
} from '../api/orgs';
import type { OrgMember, OrgRoleItem, PermissionInfo } from '../api/orgs';
import { useAuth } from '../auth/useAuth';
import JoinManager from '../components/JoinManager';
import RoleModal from '../components/RoleModal';
import { useOrg } from '../org/useOrg';
import { orgErrorText } from '../utils/orgErrors';
import './EmployeesPage.css';

type Tab = 'members' | 'roles' | 'join';
type Loaded = { key: string; members: OrgMember[]; roles: OrgRoleItem[]; error: string | null };

function formatJoined(iso: string): string {
  return new Date(iso).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
}

export default function OrganizationPage() {
  const { user } = useAuth();
  const { current, loading: orgLoading, reload: reloadOrgs } = useOrg();

  const [tab, setTab] = useState<Tab>('members');
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<Loaded | null>(null);
  const [catalog, setCatalog] = useState<PermissionInfo[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [roleModal, setRoleModal] = useState<{ role: OrgRoleItem | null } | null>(null);

  const myPermissions = current?.permissions ?? [];
  const canMembers = myPermissions.includes('members.manage');
  const canRoles = myPermissions.includes('roles.manage');
  const canSeeRoles = canMembers || canRoles;
  const canRename = myPermissions.includes('org.manage');
  const canJoin = myPermissions.includes('employees.manage') || myPermissions.includes('members.manage');

  const orgId = current?.id ?? null;
  const key = `${orgId}|${reload}`;
  const loading = orgId !== null && result?.key !== key;

  useEffect(() => {
    if (!orgId) return;
    const controller = new AbortController();

    Promise.all([
      listMembers(orgId, controller.signal),
      canSeeRoles ? listRoles(orgId, controller.signal) : Promise.resolve<OrgRoleItem[]>([]),
    ])
      .then(([members, roles]) => setResult({ key, members, roles, error: null }))
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setResult({ key, members: [], roles: [], error: orgErrorText(err) });
      });

    return () => controller.abort();
  }, [key, orgId, canSeeRoles]);

  // Danh mục quyền (cho các ô tích chọn khi tạo hoặc sửa vai trò)
  useEffect(() => {
    if (!canSeeRoles) return;
    let cancelled = false;
    listPermissions()
      .then((list) => {
        if (!cancelled) setCatalog(list);
      })
      .catch(() => {
        // Không tải được thì hộp thoại vai trò sẽ trống; thử lại khi mở lại trang
      });
    return () => {
      cancelled = true;
    };
  }, [canSeeRoles]);

  // Thông báo thành công tự tắt sau 4 giây
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  const members = result?.members ?? [];
  const roles = result?.roles ?? [];
  const errorMessage = !loading ? (result?.error ?? null) : null;

  // Chạy một thao tác, rồi luôn tải lại để thấy dữ liệu thật từ Backend
  const run = async (action: () => Promise<void>, message: string) => {
    setActionError(null);
    try {
      await action();
      setNotice(message);
    } catch (err) {
      setActionError(orgErrorText(err));
    } finally {
      setReload((c) => c + 1);
      reloadOrgs();
    }
  };

  const handleRename = () => {
    if (!current) return;
    const name = window.prompt('Tên mới của tổ chức', current.name);
    if (name === null || name.trim().length < 2) return;
    void run(() => renameOrg(current.id, name.trim()), 'Đã đổi tên tổ chức.');
  };

  if (orgLoading) {
    return <div className="empty-state">Đang tải...</div>;
  }

  if (!current) {
    return (
      <div className="empty-state">
        <h2>Bạn chưa thuộc tổ chức nào</h2>
        <p>Bấm nút + ở thanh trên cùng để tạo tổ chức mới.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="page-header-row">
        <div className="page-header">
          <h1>{current.name}</h1>
          <p>
            Vai trò của bạn: <strong>{current.roleName}</strong>
          </p>
        </div>
        {canRename && (
          <button className="btn-outline" onClick={handleRename}>
            Đổi tên tổ chức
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
          aria-selected={tab === 'members'}
          className={`tab ${tab === 'members' ? 'tab--active' : ''}`}
          onClick={() => setTab('members')}
        >
          Thành viên
        </button>
        {canSeeRoles && (
          <button
            role="tab"
            aria-selected={tab === 'roles'}
            className={`tab ${tab === 'roles' ? 'tab--active' : ''}`}
            onClick={() => setTab('roles')}
          >
            Vai trò
          </button>
        )}
        {canJoin && (
          <button
            role="tab"
            aria-selected={tab === 'join'}
            className={`tab ${tab === 'join' ? 'tab--active' : ''}`}
            onClick={() => setTab('join')}
          >
            Tham gia
          </button>
        )}
      </div>

      {tab === 'join' && canJoin && (
        <JoinManager orgId={current.id} orgName={current.name} onChanged={() => setReload((c) => c + 1)} />
      )}

      {tab !== 'join' && result === null && <div className="empty-state">Đang tải...</div>}

      {tab !== 'join' && errorMessage && (
        <div className="empty-state empty-state--error" role="alert">
          <h2>Không tải được dữ liệu</h2>
          <p>{errorMessage}</p>
          <button className="btn-outline state-action" onClick={() => setReload((c) => c + 1)}>
            Thử lại
          </button>
        </div>
      )}

      {/* ===== Tab Thành viên ===== */}
      {!errorMessage && result && tab === 'members' && (
        <div className={`table-wrap ${loading ? 'is-loading' : ''}`} aria-busy={loading}>
          <table className="table">
            <thead>
              <tr>
                <th>Thành viên</th>
                <th>Liên hệ công việc</th>
                <th>Vai trò</th>
                <th>Tham gia</th>
                <th>
                  <span className="sr-only">Thao tác</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => {
                const isMe = m.userId === user?.id;
                const canChange = canMembers && !m.isOwner && !isMe;

                return (
                  <tr key={m.userId}>
                    <td>
                      <div className="cell-name">{m.name ?? m.email}</div>
                      <div className="cell-sub">{m.email}</div>
                    </td>
                    <td>
                      {m.workEmail ?? '—'}
                      {m.workPhone && <div className="cell-sub">{m.workPhone}</div>}
                    </td>
                    <td>
                      {canChange ? (
                        <select
                          className="select"
                          aria-label={`Vai trò của ${m.email}`}
                          value={m.roleId}
                          onChange={(e) =>
                            void run(
                              () => changeMemberRole(current.id, m.userId, e.target.value),
                              'Đã đổi vai trò.',
                            )
                          }
                        >
                          {roles
                            .filter((r) => !r.isOwner)
                            .map((r) => (
                              <option
                                key={r.id}
                                value={r.id}
                                disabled={
                                  r.id !== m.roleId &&
                                  !r.permissions.every((p) => myPermissions.includes(p))
                                }
                              >
                                {r.name}
                              </option>
                            ))}
                        </select>
                      ) : (
                        <span className="badge">{m.roleName}</span>
                      )}
                    </td>
                    <td>{formatJoined(m.joinedAt)}</td>
                    <td>
                      {canChange && (
                        <button
                          className="icon-btn"
                          title="Xóa khỏi tổ chức"
                          aria-label={`Xóa ${m.email} khỏi tổ chức`}
                          onClick={() => {
                            if (window.confirm(`Xóa ${m.email} khỏi tổ chức?`)) {
                              void run(() => removeMember(current.id, m.userId), 'Đã xóa thành viên.');
                            }
                          }}
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                      {isMe && !m.isOwner && (
                        <button
                          className="btn-outline btn-small"
                          onClick={() => {
                            if (window.confirm('Bạn muốn rời khỏi tổ chức này?')) {
                              void run(() => removeMember(current.id, m.userId), 'Bạn đã rời tổ chức.');
                            }
                          }}
                        >
                          Rời tổ chức
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* ===== Tab Vai trò ===== */}
      {!errorMessage && result && tab === 'roles' && canSeeRoles && (
        <>
          {canRoles && (
            <div style={{ marginBottom: 12 }}>
              <button
                className="btn-primary btn-primary--inline"
                onClick={() => setRoleModal({ role: null })}
              >
                <Plus size={16} aria-hidden="true" />
                Tạo vai trò
              </button>
            </div>
          )}

          <div className={`table-wrap ${loading ? 'is-loading' : ''}`} aria-busy={loading}>
            <table className="table">
              <thead>
                <tr>
                  <th>Vai trò</th>
                  <th>Quyền</th>
                  <th>Số người</th>
                  <th>
                    <span className="sr-only">Thao tác</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {roles.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <div className="cell-name">{r.name}</div>
                      <div className="cell-sub">{r.description ?? ''}</div>
                    </td>
                    <td>{r.isOwner ? 'Toàn quyền' : `${r.permissions.length} quyền`}</td>
                    <td>{r.memberCount}</td>
                    <td>
                      {canRoles && !r.isOwner && (
                        <div className="row-actions">
                          <button
                            className="icon-btn"
                            title="Sửa vai trò"
                            aria-label={`Sửa vai trò ${r.name}`}
                            onClick={() => setRoleModal({ role: r })}
                          >
                            <Pencil size={16} />
                          </button>
                          <button
                            className="icon-btn"
                            title="Xóa vai trò"
                            aria-label={`Xóa vai trò ${r.name}`}
                            onClick={() => {
                              if (window.confirm(`Xóa vai trò "${r.name}"?`)) {
                                void run(() => deleteRole(current.id, r.id), 'Đã xóa vai trò.');
                              }
                            }}
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {roleModal && (
        <RoleModal
          orgId={current.id}
          role={roleModal.role}
          catalog={catalog}
          myPermissions={myPermissions}
          onClose={() => setRoleModal(null)}
          onSaved={(message) => {
            setRoleModal(null);
            setNotice(message);
            setReload((c) => c + 1);
          }}
        />
      )}
    </div>
  );
}