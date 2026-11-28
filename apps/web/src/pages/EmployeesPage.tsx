import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { ApiError, isAbortError } from '../api/http';
import { listEmployees } from '../api/employees';
import type { EmployeeListResponse, EmployeeStatus } from '../api/employees';
import { listDepartments, listPositions } from '../api/lookups';
import type { DepartmentOption, PositionOption } from '../api/lookups';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { formatDate, statusLabels } from '../utils/format';
import './EmployeesPage.css';

const PAGE_SIZE = 10;

// Kết quả của một lần gọi API, gắn kèm "key" để biết nó thuộc yêu cầu nào
type Result = { key: string; data: EmployeeListResponse | null; error: string | null };

export default function EmployeesPage() {
  // ===== Điều kiện lọc =====
  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [positionId, setPositionId] = useState('');
  const [status, setStatus] = useState<EmployeeStatus | ''>('');
  const [page, setPage] = useState(1);
  const [reloadCount, setReloadCount] = useState(0); // tăng lên mỗi khi bấm "Thử lại"

  // ===== Dữ liệu =====
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [positions, setPositions] = useState<PositionOption[]>([]);
  const [result, setResult] = useState<Result | null>(null);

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

  // Nạp danh sách phòng ban và chức vụ cho các ô lọc (một lần khi mở trang)
  useEffect(() => {
    let cancelled = false;

    Promise.all([listDepartments(), listPositions()])
      .then(([departmentList, positionList]) => {
        if (cancelled) return;
        setDepartments(departmentList);
        setPositions(positionList);
      })
      .catch(() => {
        // Nếu lỗi, ô lọc sẽ trống; danh sách chính vẫn dùng được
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

  const data = result?.data ?? null;
  const errorMessage = !loading ? (result?.error ?? null) : null;
  const hasFilter =
    debouncedSearch !== '' || departmentId !== '' || positionId !== '' || status !== '';

  const clearFilters = () => {
    setSearch('');
    setDepartmentId('');
    setPositionId('');
    setStatus('');
    setPage(1);
  };

  return (
    <div>
      <div className="page-header">
        <h1>Nhân viên</h1>
        <p>Danh sách hồ sơ nhân sự của công ty</p>
      </div>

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

      {/* ===== Trạng thái ĐANG TẢI lần đầu ===== */}
      {!errorMessage && !data && <div className="empty-state">Đang tải danh sách...</div>}

      {/* ===== Trạng thái TRỐNG ===== */}
      {!errorMessage && data && data.items.length === 0 && !loading && (
        <div className="empty-state">
          <h2>{hasFilter ? 'Không tìm thấy nhân viên phù hợp' : 'Chưa có nhân viên nào'}</h2>
          <p>
            {hasFilter
              ? 'Hãy thử đổi từ khóa hoặc bỏ bớt bộ lọc.'
              : 'Nhân viên mới sẽ hiển thị ở đây sau khi được thêm vào hệ thống.'}
          </p>
          {hasFilter && (
            <button className="btn-outline state-action" onClick={clearFilters}>
              Xóa bộ lọc
            </button>
          )}
        </div>
      )}

      {/* ===== BẢNG DỮ LIỆU ===== */}
      {!errorMessage && data && data.items.length > 0 && (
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
                </tr>
              </thead>
              <tbody>
                {data.items.map((e) => (
                  <tr key={e.id}>
                    <td className="mono">{e.employeeCode}</td>
                    <td>
                      <div className="cell-name">{e.fullName}</div>
                      <div className="cell-sub">{e.email}</div>
                    </td>
                    <td>{e.department?.name ?? '—'}</td>
                    <td>{e.position?.title ?? '—'}</td>
                    <td>{formatDate(e.hireDate)}</td>
                    <td>
                      <span className={`status-badge status-badge--${e.status.toLowerCase()}`}>
                        {statusLabels[e.status]}
                      </span>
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
    </div>
  );
}