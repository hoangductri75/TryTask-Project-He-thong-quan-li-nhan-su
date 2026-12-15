import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Copy, Download, RefreshCw } from 'lucide-react';
import { isAbortError } from '../api/http';
import {
  approveJoin,
  disableJoinCode,
  getJoinCode,
  getJoinOverview,
  rejectJoin,
  resetJoinCode,
  sendInvite,
} from '../api/join';
import type { JoinOverview } from '../api/join';
import { joinErrorText } from '../utils/joinErrors';
import './JoinManager.css';

type Props = { orgId: string; orgName: string; onChanged?: () => void };

function when(iso: string): string {
  return new Date(iso).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour12: false,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// Phía tổ chức: mã mời + QR, duyệt yêu cầu xin vào, mời bằng email
export default function JoinManager({ orgId, orgName, onChanged }: Props) {
  const [code, setCode] = useState<string | null | undefined>(undefined); // undefined = đang tải
  const [overview, setOverview] = useState<JoinOverview | null>(null);
  const [roleFor, setRoleFor] = useState<Record<string, string>>({});
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const [c, o] = await Promise.all([getJoinCode(orgId, signal), getJoinOverview(orgId, signal)]);
        setCode(c);
        setOverview(o);
      } catch (err) {
        if (!isAbortError(err)) setError(joinErrorText(err));
      }
    },
    [orgId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const link = code ? `${window.location.origin}/join?code=${code}` : '';

  const act = async (key: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      await fn();
      if (ok) setNotice(ok);
    } catch (err) {
      setError(joinErrorText(err));
    } finally {
      setBusy(null);
      await load();
      onChanged?.();
    }
  };

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(`Đã sao chép ${what}.`);
    } catch {
      setError('Không sao chép được, hãy chọn và sao chép thủ công.');
    }
  };

  // Tải mã QR về dạng ảnh PNG để in/dán
  const downloadQr = () => {
    const svg = document.getElementById('join-qr-svg');
    if (!svg) return;
    const xml = new XMLSerializer().serializeToString(svg);
    const img = new Image();
    img.onload = () => {
      const size = 640;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(img, 0, 0, size, size);
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `qr-tham-gia-${orgName.replace(/[^\p{L}\p{N}]+/gu, '-')}.png`;
      a.click();
    };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
  };

  const handleInvite = async (e: FormEvent) => {
    e.preventDefault();
    const email = inviteEmail.trim();
    if (!email) return;
    await act(
      'invite',
      async () => {
        await sendInvite(orgId, email, inviteRole || undefined);
        setInviteEmail('');
      },
      `Đã gửi lời mời tới ${email}. Người nhận đăng nhập bằng email này sẽ thấy lời mời.`,
    );
  };

  if (code === undefined && !error) return <div className="empty-state">Đang tải...</div>;

  return (
    <div className="join-mgr">
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
      {error && (
        <div className="alert-error" role="alert">
          {error}
        </div>
      )}

      {/* ===== Mã mời + QR ===== */}
      <section className="join-mgr-card">
        <h3>Mã mời và mã QR</h3>
        <p className="join-mgr-hint">
          Nhân viên quét QR hoặc nhập mã để xin tham gia, sau đó bạn duyệt ở danh sách bên dưới. Ai có mã cũng chỉ gửi
          được yêu cầu, không tự vào được.
        </p>
        {code ? (
          <div className="join-mgr-code">
            <div className="join-mgr-qr">
              <QRCodeSVG id="join-qr-svg" value={link} size={160} marginSize={2} />
            </div>
            <div className="join-mgr-code-info">
              <div className="join-mgr-code-text">{code}</div>
              <div className="join-mgr-link">{link}</div>
              <div className="join-mgr-actions">
                <button className="btn-outline" onClick={() => void copy(code, 'mã')}>
                  <Copy size={14} /> Sao chép mã
                </button>
                <button className="btn-outline" onClick={() => void copy(link, 'đường dẫn')}>
                  <Copy size={14} /> Sao chép liên kết
                </button>
                <button className="btn-outline" onClick={downloadQr}>
                  <Download size={14} /> Tải ảnh QR
                </button>
                <button
                  className="btn-outline"
                  disabled={busy === 'reset'}
                  onClick={() => {
                    if (window.confirm('Tạo mã mới? Mã và QR cũ sẽ không dùng được nữa.')) {
                      void act('reset', async () => setCode(await resetJoinCode(orgId)), 'Đã tạo mã mới.');
                    }
                  }}
                >
                  <RefreshCw size={14} /> Đổi mã
                </button>
                <button
                  className="btn-outline"
                  disabled={busy === 'off'}
                  onClick={() => {
                    if (window.confirm('Tắt mã mời? Không ai xin tham gia bằng mã được nữa cho tới khi bạn tạo mã mới.')) {
                      void act('off', () => disableJoinCode(orgId), 'Đã tắt mã mời.');
                    }
                  }}
                >
                  Tắt mã
                </button>
              </div>
            </div>
          </div>
        ) : (
          <button
            className="btn-primary btn-primary--inline"
            disabled={busy === 'reset'}
            onClick={() => void act('reset', async () => setCode(await resetJoinCode(orgId)), 'Đã tạo mã mời.')}
          >
            Tạo mã mời và QR
          </button>
        )}
      </section>

      {/* ===== Yêu cầu đang chờ ===== */}
      <section className="join-mgr-card">
        <h3>Yêu cầu xin tham gia {overview && overview.requests.length > 0 && `(${overview.requests.length})`}</h3>
        {overview && overview.requests.length === 0 && <p className="join-mgr-hint">Chưa có yêu cầu nào đang chờ.</p>}
        {overview?.requests.map((r) => (
          <div className="join-mgr-row" key={r.id}>
            <div className="join-mgr-who">
              <strong>{r.fullName ?? r.email}</strong>
              <span>{r.email}</span>
              {r.message && <span className="join-mgr-msg">“{r.message}”</span>}
              <span>{when(r.createdAt)}</span>
            </div>
            <div className="join-mgr-row-actions">
              <select
                className="select"
                aria-label="Vai trò"
                value={roleFor[r.id] ?? ''}
                onChange={(e) => setRoleFor((m) => ({ ...m, [r.id]: e.target.value }))}
              >
                <option value="">Vai trò: Nhân viên</option>
                {overview.roles
                  .filter((x) => x.name !== 'Nhân viên')
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
              </select>
              <button
                className="btn-primary btn-primary--inline"
                disabled={busy === r.id}
                onClick={() =>
                  void act(r.id, () => approveJoin(orgId, r.id, roleFor[r.id] || undefined), `Đã duyệt ${r.email}.`)
                }
              >
                Duyệt
              </button>
              <button
                className="btn-outline"
                disabled={busy === r.id}
                onClick={() => void act(r.id, () => rejectJoin(orgId, r.id), 'Đã từ chối yêu cầu.')}
              >
                Từ chối
              </button>
            </div>
          </div>
        ))}
      </section>

      {/* ===== Mời bằng email ===== */}
      <section className="join-mgr-card">
        <h3>Mời người khác bằng email</h3>
        <form className="join-mgr-invite" onSubmit={handleInvite}>
          <input
            className="input"
            type="email"
            placeholder="email@congty.com"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            required
          />
          <select className="select" aria-label="Vai trò" value={inviteRole} onChange={(e) => setInviteRole(e.target.value)}>
            <option value="">Vai trò: Nhân viên</option>
            {overview?.roles
              .filter((x) => x.name !== 'Nhân viên')
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
          </select>
          <button className="btn-primary btn-primary--inline" disabled={busy === 'invite'} type="submit">
            Gửi lời mời
          </button>
        </form>
        {overview && overview.invites.length > 0 && (
          <>
            <h4>Lời mời đang chờ phản hồi</h4>
            {overview.invites.map((i) => (
              <div className="join-mgr-row" key={i.id}>
                <div className="join-mgr-who">
                  <strong>{i.email}</strong>
                  <span>{when(i.createdAt)}</span>
                </div>
                <button
                  className="btn-outline"
                  disabled={busy === i.id}
                  onClick={() => void act(i.id, () => rejectJoin(orgId, i.id), 'Đã thu hồi lời mời.')}
                >
                  Thu hồi
                </button>
              </div>
            ))}
          </>
        )}
      </section>
    </div>
  );
}
