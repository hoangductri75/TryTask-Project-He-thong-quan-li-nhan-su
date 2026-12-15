import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Pencil, Plus, Search, Trash2, Wallet } from 'lucide-react';
import { ApiError, isAbortError } from '../api/http';
import { deleteEmployee, listEmployees } from '../api/employees';
import type { Employee, EmployeeListResponse, EmployeeStatus } from '../api/employees';
import { listDepartments, listPositions } from '../api/lookups';
import type { DepartmentOption, PositionOption } from '../api/lookups';
import AccountModal from '../components/AccountModal';
import Avatar from '../components/Avatar';
import ConfirmDialog from '../components/ConfirmDialog';
import PersonModal from '../components/PersonModal';
import EmployeeFormModal from '../components/EmployeeFormModal';
import SalaryModal from '../components/SalaryModal';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { formatDate, statusLabels } from '../utils/format';
import './EmployeesPage.css';

const PAGE_SIZE = 10;

// Kết quả của một lần gọi API, gắn kèm "key" để biết nó thuộc yêu cầu nào
type Result = { key: string; data: EmployeeListResponse | null; error: string | null };

// Hộp thoại: null = đóng; employee = null là thêm mới, có giá trị là sửa
type ModalState = { employee: Employee | null } | null;

export default function EmployeesPage() {
  // ===== Điều kiện lọc =====
  const [search, setSearch] = useState('');
  // Có thể mở sẵn bộ lọc từ Tổng quan: /employees?status=ACTIVE&department=<id>
  const [searchParams] = useSearchParams();
  const [departmentId, setDepartmentId] = useState(searchParams.get('department') ?? '');
  const [positionId, setPositionId] = useState('');
  const [status, setStatus] = useState<EmployeeStatus | ''>(() => {
    const v = searchParams.get('status');
    return v && v in statusLabels ? (v as EmployeeStatus) : '';
  });
  const [page, setPage] = useState(1);
  const [reloadCount, setReloadCount] = useState(0); // tăng lên để tải lại danh sách

  // ===== Dữ liệu =====
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [positions, setPositions] = useState<PositionOption[]>([]);
  const [result, setResult] = useState<Result | null>(null);

  // ===== Hộp thoại và thông báo =====
  const [modal, setModal] = useState<ModalState>(null);
  const [accountFor, setAccountFor] = useState<Employee | null>(null);
  const [viewId, setViewId] = useState<string | null>(null);
  const [salaryFor, setSalaryFor] = useState<Employee | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Xóa nhân viên: mở hộp xác nhận giữa màn hình. Người đã nghỉ việc (xóa vĩnh viễn) phải xác nhận hai lần.
  const [confirmDel, setConfirmDel] = useState<{ emp: Employee; step: 1 | 2 } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleDelete = (emp: Employee) => setConfirmDel({ emp, step: 1 });

  const runDelete = async () => {
    if (!confirmDel) return;
    const { emp } = confirmDel;
    const permanent = emp.status === 'RESIGNED';
    // Xóa vĩnh viễn: bước 1 chỉ chuyển sang bước 2
    if (permanent && confirmDel.step === 1) {
      setConfirmDel({ emp, step: 2 });
      return;
    }
    setDeleting(true);
    try {
      await deleteEmployee(emp.id, permanent);
      setNotice(`Đã xóa nhân viên ${emp.fullName}.`);
      setReloadCount((c) => c + 1);
    } catch (err) {
      setNotice(err instanceof ApiError && err.serverMessage ? err.serverMessage : 'Không xóa được nhân viên.');
    } finally {
      setDeleting(false);
      setConfirmDel(null);
    }
  };

  // Chờ người dùng gõ xong mới tìm
  const debouncedSearch = useDebouncedValue(search.trim(), 400);

  // Mỗi tổ hợp điều kiện có một "key" riêng
  const requestKey = JSON.stringify([
    debouncedSearch,
    departmentId,
    positionId,
    status,
    page,
    reloadCount,
  ]);

  // Đang tải = kết quả đang có chưa thuộc về yêu cầu hiện tại
  const loading = result?.key !== requestKey;

  // Nạp danh sách phòng ban và chức vụ cho các ô lọc và form (một lần khi mở trang)
  useEffect(() => {
    let cancelled = false;

    Promise.all([listDepartments(), listPositions()])
      .then(([departmentList, positionList]) => {
        if (cancelled) return;
        setDepartments(departmentList);
        setPositions(positionList);
      })
      .catch(() => {
        // Nếu lỗi, ô chọn sẽ trống; danh sách chính vẫn dùng được
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Nạp danh sách nhân viên mỗi khi điều kiện thay đổi
  useEffect(() => {
    const controller = new AbortController();

    listEmployees(
      {
        search: debouncedSearch || undefined,
        departmentId: departmentId || undefined,
        positionId: positionId || undefined,
        status: status || undefined,
        page,
        pageSize: PAGE_SIZE,
      },
      controller.signal,
    )
      .then((data) => setResult({ key: requestKey, data, error: null }))
      .catch((err: unknown) => {
        if (isAbortError(err)) return; // yêu cầu cũ bị hủy, bỏ qua
        const message = err instanceof ApiError ? err.message : 'Đã xảy ra lỗi không xác định.';
        setResult({ key: requestKey, data: null, error: message });
      });

    // Điều kiện đổi hoặc rời trang: hủy yêu cầu cũ
    return () => controller.abort();
  }, [requestKey, debouncedSearch, departmentId, positionId, status, page]);

  // Thông báo thành công tự tắt sau 4 giây
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  const data = result?.data ?? null;
  const errorMessage = !loading ? (result?.error ?? null) : null;
  const hasFilter =
    debouncedSearch !== '' || departmentId !== '' || positionId !== '' || status !== '';
  const isEmpty = data !== null && data.items.length === 0;

  const clearFilters = () => {
    setSearch('');
    setDepartmentId('');
    setPositionId('');
    setStatus('');
    setPage(1);
  };

  const handleSaved = (message: string) => {
    setModal(null);
    setNotice(message);
    setReloadCount((c) => c + 1); // tải lại danh sách để thấy thay đổi
  };

  return (
    <div>
      <div className="page-header-row">
        <div className="page-header">
          <h1>Nhân viên</h1>
          <p>Danh sách hồ sơ nhân sự của công ty</p>
        </div>
        <button
          className="btn-primary btn-primary--inline"
          onClick={() => setModal({ employee: null })}
        >
          <Plus size={16} aria-hidden="true" />
          Thêm nhân viên
        </button>
      </div>

      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}

      {/* ===== Thanh tìm kiếm và bộ lọc ===== */}
      <div className="toolbar">
        <div className="search-box">
          <Search size={16} aria-hidden="true" />
          <input
            className="input"
            type="search"
            placeholder="Tìm theo tên, mã nhân viên hoặc email"
            aria-label="Tìm kiếm nhân viên"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>

        <select
          className="select"
          aria-label="Lọc theo phòng ban"
          value={departmentId}
          onChange={(e) => {
            setDepartmentId(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Tất cả phòng ban</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>

        <select
          className="select"
          aria-label="Lọc theo chức vụ"
          value={positionId}
          onChange={(e) => {
            setPositionId(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Tất cả chức vụ</option>
          {positions.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>

        <select
          className="select"
          aria-label="Lọc theo trạng thái"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as EmployeeStatus | '');
            setPage(1);
          }}
        >
          <option value="">Mọi trạng thái</option>
          {(Object.keys(statusLabels) as EmployeeStatus[]).map((s) => (
            <option key={s} value={s}>
              {statusLabels[s]}
            </option>
          ))}
        </select>
      </div>

      {/* ===== Trạng thái LỖI ===== */}
      {errorMessage && (
        <div className="empty-state empty-state--error" role="alert">
          <h2>Không tải được danh sách</h2>
          <p>{errorMessage}</p>
          <button className="btn-outline state-action" onClick={() => setReloadCount((c) => c + 1)}>
            Thử lại
          </button>
        </div>
      )}

      {/* ===== Trạng thái ĐANG TẢI ===== */}
      {!errorMessage && (data === null || (loading && isEmpty)) && (
        <div className="empty-state">Đang tải danh sách...</div>
      )}

      {/* ===== Trạng thái TRỐNG ===== */}
      {!errorMessage && isEmpty && !loading && (
        <div className="empty-state">
          <h2>{hasFilter ? 'Không tìm thấy nhân viên phù hợp' : 'Chưa có nhân viên nào'}</h2>
          <p>
            {hasFilter
              ? 'Hãy thử đổi từ khóa hoặc bỏ bớt bộ lọc.'
              : 'Bấm "Thêm nhân viên" để tạo hồ sơ đầu tiên.'}
          </p>
          {hasFilter && (
            <button className="btn-outline state-action" onClick={clearFilters}>
              Xóa bộ lọc
            </button>
          )}
        </div>
      )}

      {/* ===== BẢNG DỮ LIỆU ===== */}
      {!errorMessage && data !== null && data.items.length > 0 && (
        <>
          <div className={`table-wrap ${loading ? 'is-loading' : ''}`} aria-busy={loading}>
            <table className="table">
              <thead>
                <tr>
                  <th>Mã NV</th>
                  <th>Nhân viên</th>
                  <th>Phòng ban</th>
                  <th>Chức vụ</th>
                  <th>Ngày vào làm</th>
                  <th>Trạng thái</th>
                  <th>Tài khoản</th>
                  <th>
                    <span className="sr-only">Thao tác</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((emp) => (
                  <tr key={emp.id}>
                    <td className="mono">{emp.employeeCode}</td>
                    <td>
                      <div className="cell-name">
                        <button type="button" className="link-btn" onClick={() => setViewId(emp.id)}>
                          <Avatar name={emp.fullName} url={emp.avatarUrl} size={26} /> {emp.fullName}
                        </button>
                      </div>
                      <div className="cell-sub">{emp.email}</div>
                    </td>
                    <td>{emp.department?.name ?? '—'}</td>
                    <td>{emp.position?.title ?? '—'}</td>
                    <td>{formatDate(emp.hireDate)}</td>
                    <td>
                      <span className={`status-badge status-badge--${emp.status.toLowerCase()}`}>
                        {statusLabels[emp.status]}
                      </span>
                    </td>
                    <td>
                      {emp.hasAccount ? (
                        <span className="account-badge">Đã có</span>
                      ) : emp.status === 'RESIGNED' ? (
                        '—'
                      ) : (
                        <button
                          className="btn-outline btn-small"
                          onClick={() => setAccountFor(emp)}
                        >
                          Cấp tài khoản
                        </button>
                      )}
                    </td>
                    <td>
                      <div className="row-actions">
                        <button
                          className="icon-btn"
                          title="Cấu hình lương"
                          aria-label={`Cấu hình lương ${emp.fullName}`}
                          onClick={() => setSalaryFor(emp)}
                        >
                          <Wallet size={16} />
                        </button>
                        <button
                          className="icon-btn"
                          title="Sửa"
                          aria-label={`Sửa ${emp.fullName}`}
                          onClick={() => setModal({ employee: emp })}
                        >
                          <Pencil size={16} />
                        </button>
                        <button
                          className="icon-btn"
                          title={emp.status === 'RESIGNED' ? 'Xóa vĩnh viễn' : 'Xóa'}
                          aria-label={`Xóa ${emp.fullName}`}
                          onClick={() => handleDelete(emp)}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* ===== Phân trang ===== */}
          <div className="pagination">
            <span>
              Trang {data.page}/{data.totalPages} · {data.total} nhân viên
            </span>
            <div className="pagination-actions">
              <button
                className="btn-outline"
                onClick={() => setPage((p) => p - 1)}
                disabled={loading || data.page <= 1}
              >
                Trước
              </button>
              <button
                className="btn-outline"
                onClick={() => setPage((p) => p + 1)}
                disabled={loading || data.page >= data.totalPages}
              >
                Sau
              </button>
            </div>
          </div>
        </>
      )}

      {/* ===== Hộp thoại thêm / sửa ===== */}
      {modal && (
        <EmployeeFormModal
          employee={modal.employee}
          departments={departments}
          positions={positions}
          onClose={() => setModal(null)}
          onSaved={handleSaved}
        />
      )}

      {/* ===== Hộp thoại cấu hình lương ===== */}
      {salaryFor && (
        <SalaryModal
          employee={salaryFor}
          onClose={() => setSalaryFor(null)}
          onSaved={(message) => {
            setSalaryFor(null);
            setNotice(message);
          }}
        />
      )}

      {viewId && <PersonModal personId={viewId} onClose={() => setViewId(null)} />}

      {/* ===== Hộp xác nhận xóa nhân viên (giữa màn hình) ===== */}
      {confirmDel && confirmDel.emp.status !== 'RESIGNED' && (
        <ConfirmDialog
          key="del-normal"
          title="Xóa nhân viên?"
          danger
          confirmText="Xóa"
          busy={deleting}
          onConfirm={() => void runDelete()}
          onCancel={() => setConfirmDel(null)}
        >
          <p>
            Xóa <strong>{confirmDel.emp.fullName}</strong> ({confirmDel.emp.employeeCode}). Thao tác này không thể hoàn tác.
          </p>
        </ConfirmDialog>
      )}
      {confirmDel && confirmDel.emp.status === 'RESIGNED' && confirmDel.step === 1 && (
        <ConfirmDialog
          key="del-perm-1"
          title="Xóa vĩnh viễn hồ sơ?"
          danger
          confirmText="Tiếp tục"
          onConfirm={() => void runDelete()}
          onCancel={() => setConfirmDel(null)}
        >
          <p>
            <strong>{confirmDel.emp.fullName}</strong> ({confirmDel.emp.employeeCode}) sẽ bị xóa cùng toàn bộ chấm công và nghỉ phép, không thể khôi phục.
          </p>
          <p>Phiếu lương cũ vẫn được giữ lại trong bảng lương (chỉ còn tên và mã nhân viên dạng chữ).</p>
        </ConfirmDialog>
      )}
      {confirmDel && confirmDel.emp.status === 'RESIGNED' && confirmDel.step === 2 && (
        <ConfirmDialog
          key="del-perm-2"
          title="Xác nhận lần cuối"
          danger
          confirmText="Xóa vĩnh viễn"
          busy={deleting}
          onConfirm={() => void runDelete()}
          onCancel={() => setConfirmDel(null)}
        >
          <p>
            Bạn chắc chắn muốn xóa vĩnh viễn <strong>{confirmDel.emp.fullName}</strong>?
          </p>
        </ConfirmDialog>
      )}

      {/* ===== Hộp thoại cấp tài khoản ===== */}
      {accountFor && (
        <AccountModal
          employee={accountFor}
          onClose={() => setAccountFor(null)}
          onCreated={() => setReloadCount((c) => c + 1)}
        />
      )}
    </div>
  );
}