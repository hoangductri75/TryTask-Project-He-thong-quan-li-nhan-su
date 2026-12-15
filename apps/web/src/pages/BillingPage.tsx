import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { createPayment, getBilling, getPlans } from '../api/billing';
import type { BillingInfo, Plans } from '../api/billing';
import { ApiError, isAbortError } from '../api/http';
import { useOrg } from '../org/useOrg';
import { dateVN, money, planLabel } from '../utils/plan';
import './AdminPage.css';

const paymentStatus: Record<string, string> = {
  PENDING: 'Chờ xác nhận',
  CONFIRMED: 'Đã xác nhận',
  REJECTED: 'Bị từ chối',
};

// Thu nhỏ ảnh bill (tối đa 1200px, JPEG) trước khi gửi để nhẹ
async function fileToDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.8);
}

function formatBytes(n: number): string {
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export default function BillingPage() {
  const { current, loading: orgLoading } = useOrg();
  const orgId = current?.id ?? null;

  const [plans, setPlans] = useState<Plans | null>(null);
  const [info, setInfo] = useState<BillingInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [reload, setReload] = useState(0);

  const [tier, setTier] = useState<number | null>(null);
  const [months, setMonths] = useState(12);
  const [note, setNote] = useState('');
  const [bill, setBill] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [qrMissing, setQrMissing] = useState(false);

  useEffect(() => {
    if (orgLoading || !orgId) return;
    const controller = new AbortController();
    Promise.all([getPlans(controller.signal), getBilling(orgId, controller.signal)])
      .then(([p, b]) => {
        setPlans(p);
        setInfo(b);
        setError(null);
        setForbidden(false);
        setTier((cur) => {
          if (cur !== null) return cur;
          const fit = p.tiers.find((t) => t.maxEmployees >= b.employeeCount);
          return fit?.maxEmployees ?? null;
        });
      })
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        if (err instanceof ApiError && err.status === 403) setForbidden(true);
        else setError('Không tải được thông tin gói. Vui lòng thử lại.');
      });
    return () => controller.abort();
  }, [orgId, orgLoading, reload]);

  const price = useMemo(() => {
    if (!plans || tier === null) return null;
    const t = plans.tiers.find((x) => x.maxEmployees === tier);
    const d = plans.discounts.find((x) => x.months === months);
    if (!t || !d) return null;
    const amount = Math.round((t.pricePerMonth * months * (100 - d.percent)) / 100);
    return { perMonth: t.pricePerMonth, percent: d.percent, amount };
  }, [plans, tier, months]);

  if (forbidden) {
    return (
      <div className="empty-state">
        <h2>Chỉ chủ sở hữu mới xem được trang này</h2>
      </div>
    );
  }
  if (!info || !plans) {
    return <div className="page-loading">{error ?? 'Đang tải...'}</div>;
  }

  const hasPending = info.payments.some((p) => p.status === 'PENDING');

  const onPickFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      setBill(await fileToDataUrl(file));
      setError(null);
    } catch {
      setError('Không đọc được ảnh. Hãy chọn ảnh JPG hoặc PNG.');
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId || tier === null) return;
    if (!bill) {
      setError('Hãy tải lên ảnh bill chuyển khoản.');
      return;
    }
    setSending(true);
    try {
      await createPayment(orgId, { months, maxEmployees: tier, note: note.trim() || undefined, billImage: bill });
      setBill(null);
      setNote('');
      setError(null);
      setReload((c) => c + 1);
    } catch (err) {
      setError(err instanceof ApiError && err.serverMessage ? err.serverMessage : 'Không gửi được đơn. Vui lòng thử lại.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div>
      <h1>Gói sử dụng và thanh toán</h1>

      <div className="admin-card" style={{ padding: 20, marginBottom: 20 }}>
        <div>
          <strong>{info.org.name}</strong> — {planLabel(info.org.plan)}
          {info.org.accessUntil && <> — dùng được đến <strong>{dateVN(info.org.accessUntil)}</strong></>}
        </div>
        <div className="admin-reason">
          Gói hiện tại: tối đa {info.org.maxEmployees} nhân viên. Hiện có {info.employeeCount} nhân viên.
          Dung lượng tệp (tin nhắn và công việc): {formatBytes(info.storage.used)} / {formatBytes(info.storage.limit)}.
          Dùng thử miễn phí 3 tháng đầu, sau đó cần thanh toán để tiếp tục.
        </div>
      </div>

      {error && <div className="admin-error">{error}</div>}

      {info.org.isDefault ? (
        <div className="admin-card" style={{ padding: 20 }}>Tổ chức này được miễn phí.</div>
      ) : (
        <form className="admin-card" style={{ padding: 20, marginBottom: 20 }} onSubmit={submit}>
          <h2 style={{ marginTop: 0 }}>Đăng ký / gia hạn</h2>

          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
            <label>
              Quy mô
              <br />
              <select className="select" value={tier ?? ''} onChange={(e) => setTier(Number(e.target.value))}>
                {plans.tiers
                  .filter((t) => t.maxEmployees >= info.employeeCount)
                  .map((t) => (
                    <option key={t.maxEmployees} value={t.maxEmployees}>
                      Tối đa {t.maxEmployees} người — {money(t.pricePerMonth)}/tháng
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Thời hạn
              <br />
              <select className="select" value={months} onChange={(e) => setMonths(Number(e.target.value))}>
                {plans.discounts.map((d) => (
                  <option key={d.months} value={d.months}>
                    {d.months >= 12 && d.months % 12 === 0 ? `${d.months / 12} năm` : `${d.months} tháng`}
                    {d.percent > 0 ? ` (giảm ${d.percent}%)` : ''}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {price && (
            <p>
              {money(price.perMonth)} x {months} tháng, giảm {price.percent}% ={' '}
              <strong style={{ fontSize: 20 }}>{money(price.amount)}</strong>
            </p>
          )}

          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <div>
              <div>1. Quét mã để chuyển khoản. Nội dung: <strong>{info.org.name}</strong></div>
              {qrMissing ? (
                <div className="admin-reason">(Chưa có ảnh mã QR ngân hàng)</div>
              ) : (
                <img src="/qr-bank.jpg" alt="Mã QR ngân hàng" style={{ width: 220, marginTop: 8 }} onError={() => setQrMissing(true)} />
              )}
            </div>
            <div style={{ flex: 1, minWidth: 260 }}>
              <div>2. Tải ảnh bill chuyển khoản</div>
              <input type="file" accept="image/*" onChange={(e) => onPickFile(e.target.files?.[0])} style={{ marginTop: 8 }} />
              {bill && <img src={bill} alt="Bill" style={{ display: 'block', maxWidth: 240, marginTop: 8 }} />}
              <div style={{ marginTop: 12 }}>3. Ghi chú (không bắt buộc)</div>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={500}
                style={{ width: '100%', minHeight: 60, marginTop: 8, padding: 8, boxSizing: 'border-box' }}
              />
            </div>
          </div>

          <div style={{ marginTop: 16 }}>
            <button className="btn-primary" type="submit" disabled={sending || hasPending || tier === null}>
              {hasPending ? 'Đang có đơn chờ xác nhận' : sending ? 'Đang gửi...' : 'Gửi đơn thanh toán'}
            </button>
          </div>
        </form>
      )}

      <h2>Lịch sử đơn</h2>
      <div className="admin-card">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Gửi lúc</th>
              <th>Gói</th>
              <th>Số tiền</th>
              <th>Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {info.payments.map((p) => (
              <tr key={p.id}>
                <td>{dateVN(p.createdAt)}</td>
                <td>
                  Tối đa {p.maxEmployees} người, {p.months} tháng
                </td>
                <td>{money(p.amount)}</td>
                <td>
                  {paymentStatus[p.status] ?? p.status}
                  {p.rejectReason && <div className="admin-reason">Lý do: {p.rejectReason}</div>}
                </td>
              </tr>
            ))}
            {info.payments.length === 0 && (
              <tr>
                <td colSpan={4}>Chưa có đơn nào.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}