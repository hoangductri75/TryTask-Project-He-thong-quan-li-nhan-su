import { useEffect, useState } from 'react';
import {
  confirmPayment,
  getPaymentBill,
  listAdminPayments,
  rejectPayment,
} from '../api/admin';
import type { AdminPayment } from '../api/admin';
import { isAbortError } from '../api/http';
import { dateVN, money } from '../utils/plan';

const statusText: Record<string, string> = {
  PENDING: 'Chờ duyệt',
  CONFIRMED: 'Đã xác nhận',
  REJECTED: 'Đã từ chối',
};

export default function AdminPayments() {
  const [items, setItems] = useState<AdminPayment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [bill, setBill] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    listAdminPayments(controller.signal)
      .then((list) => {
        setItems(list);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!isAbortError(err)) setError('Không tải được danh sách đơn thanh toán.');
      });
    return () => controller.abort();
  }, [reload]);

  const viewBill = async (id: string) => {
    try {
      setBill(await getPaymentBill(id));
    } catch {
      setError('Không tải được ảnh bill.');
    }
  };

  const confirm = async (p: AdminPayment) => {
    if (!window.confirm(`Xác nhận đã nhận ${money(p.amount)} từ "${p.orgName}"? Hạn dùng sẽ được cộng ${p.months} tháng.`)) return;
    try {
      await confirmPayment(p.id);
      setReload((c) => c + 1);
    } catch {
      setError('Không xác nhận được đơn.');
    }
  };

  const reject = async (p: AdminPayment) => {
    const reason = window.prompt('Lý do từ chối (người dùng sẽ thấy):');
    if (!reason || reason.trim().length < 3) return;
    try {
      await rejectPayment(p.id, reason.trim());
      setReload((c) => c + 1);
    } catch {
      setError('Không từ chối được đơn.');
    }
  };

  const pending = items.filter((i) => i.status === 'PENDING').length;

  return (
    <section style={{ marginTop: 32 }}>
      <h2>Đơn thanh toán {pending > 0 && <span className="admin-badge admin-badge--off">{pending} chờ duyệt</span>}</h2>
      {error && <div className="admin-error">{error}</div>}
      <div className="admin-card">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Tổ chức</th>
              <th>Gói</th>
              <th>Số tiền</th>
              <th>Gửi lúc</th>
              <th>Trạng thái</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {items.map((p) => (
              <tr key={p.id}>
                <td>
                  <strong>{p.orgName}</strong>
                  <div className="admin-reason">{p.requesterEmail}</div>
                  {p.note && <div className="admin-reason">Ghi chú: {p.note}</div>}
                </td>
                <td>
                  Tối đa {p.maxEmployees} người, {p.months} tháng
                  {p.discountPercent > 0 && <div className="admin-reason">Giảm {p.discountPercent}%</div>}
                </td>
                <td>{money(p.amount)}</td>
                <td>{dateVN(p.createdAt)}</td>
                <td>
                  {statusText[p.status] ?? p.status}
                  {p.rejectReason && <div className="admin-reason">Lý do: {p.rejectReason}</div>}
                </td>
                <td className="admin-actions">
                  <button className="btn-outline" onClick={() => viewBill(p.id)}>
                    Xem bill
                  </button>
                  {p.status === 'PENDING' && (
                    <>
                      {' '}
                      <button className="btn-primary" onClick={() => confirm(p)}>
                        Xác nhận
                      </button>{' '}
                      <button className="btn-outline" onClick={() => reject(p)}>
                        Từ chối
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr>
                <td colSpan={6}>Chưa có đơn thanh toán nào.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {bill && (
        <div className="admin-overlay" onClick={() => setBill(null)}>
          <div className="admin-modal" onClick={(e) => e.stopPropagation()} style={{ width: 'min(720px, 94vw)' }}>
            <img src={bill} alt="Bill chuyển khoản" style={{ maxWidth: '100%', maxHeight: '75vh' }} />
            <div className="admin-modal-actions">
              <button className="btn-outline" onClick={() => setBill(null)}>
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}