import { useCallback, useEffect, useState } from 'react';
import { ScanLine } from 'lucide-react';
import type { FormEvent } from 'react';
import { ApiError, isAbortError } from '../api/http';
import {
  acceptInvite,
  cancelJoinRequest,
  declineInvite,
  getMyJoin,
  lookupJoinCode,
  sendJoinRequest,
} from '../api/join';
import type { MyInvite, MyJoinRequest } from '../api/join';
import { useOrg } from '../org/useOrg';
import { joinErrorText } from '../utils/joinErrors';
import QrScanner from './QrScanner';
import './JoinPanel.css';

type Props = { initialCode?: string; onJoined?: () => void };

const CODE_LEN = 10;
const normalize = (v: string) => v.replace(/[\s-]/g, '').toUpperCase();

// Nội dung QR có thể là đường dẫn /join?code=... hoặc chính mã tổ chức
function codeFromQr(text: string): string {
  try {
    const c = new URL(text).searchParams.get('code');
    if (c) return normalize(c);
  } catch {
    // không phải đường dẫn thì coi như mã
  }
  return normalize(text).slice(0, CODE_LEN);
}

// Phía người dùng: nhập/quét mã để xin tham gia, xem yêu cầu đã gửi, chấp nhận lời mời
export default function JoinPanel({ initialCode = '', onJoined }: Props) {
  const { reload } = useOrg();
  const [code, setCode] = useState(normalize(initialCode));
  const [orgName, setOrgName] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [requests, setRequests] = useState<MyJoinRequest[]>([]);
  const [invites, setInvites] = useState<MyInvite[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

  const loadMine = useCallback(async (signal?: AbortSignal) => {
    try {
      const data = await getMyJoin(signal);
      setRequests(data.requests);
      setInvites(data.invites);
    } catch (err) {
      if (!isAbortError(err)) {
        // Không tải được danh sách thì bỏ qua, form vẫn dùng được
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadMine(controller.signal);
    return () => controller.abort();
  }, [loadMine]);

  // Đủ độ dài mã thì tự kiểm tra và hiện tên tổ chức
  useEffect(() => {
    if (code.length < CODE_LEN) {
      setOrgName(null);
      setCodeError(null);
      return;
    }
    const controller = new AbortController();
    lookupJoinCode(code, controller.signal)
      .then(({ org }) => {
        setOrgName(org.name);
        setCodeError(null);
      })
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setOrgName(null);
        setCodeError(joinErrorText(err));
      });
    return () => controller.abort();
  }, [code]);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (code.length < CODE_LEN) return setError('Vui lòng nhập đủ mã tổ chức.');
    if (fullName.trim().length < 2) return setError('Vui lòng nhập họ tên của bạn.');
    setSending(true);
    try {
      const res = await sendJoinRequest({ code, fullName: fullName.trim(), message: message.trim() || undefined });
      setInfo(`Đã gửi yêu cầu tới "${res.orgName}". Vui lòng chờ quản lý hoặc bộ phận nhân sự duyệt.`);
      setCode('');
      setMessage('');
      await loadMine();
    } catch (err) {
      setError(joinErrorText(err));
    } finally {
      setSending(false);
    }
  };

  const act = async (id: string, fn: () => Promise<unknown>, after?: () => void) => {
    setBusyId(id);
    setError(null);
    setInfo(null);
    try {
      await fn();
      after?.();
      await loadMine();
    } catch (err) {
      setError(err instanceof ApiError && err.status === 404 ? 'Mục này không còn tồn tại.' : joinErrorText(err));
      await loadMine();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="join-panel">
      {scanning && (
        <QrScanner
          onResult={(text) => {
            setScanning(false);
            setCode(codeFromQr(text));
          }}
          onClose={() => setScanning(false)}
        />
      )}
      {invites.length > 0 && (
        <section className="join-section">
          <h3>Lời mời dành cho bạn</h3>
          {invites.map((i) => (
            <div className="join-row" key={i.id}>
              <span>
                Tổ chức <strong>{i.orgName}</strong> mời bạn tham gia
              </span>
              <span className="join-row-actions">
                <button
                  className="btn-primary btn-primary--inline"
                  disabled={busyId === i.id}
                  onClick={() =>
                    void act(i.id, () => acceptInvite(i.id), () => {
                      reload();
                      onJoined?.();
                    })
                  }
                >
                  Chấp nhận
                </button>
                <button
                  className="btn-outline"
                  disabled={busyId === i.id}
                  onClick={() => void act(i.id, () => declineInvite(i.id))}
                >
                  Từ chối
                </button>
              </span>
            </div>
          ))}
        </section>
      )}

      {requests.length > 0 && (
        <section className="join-section">
          <h3>Yêu cầu bạn đã gửi</h3>
          {requests.map((r) => (
            <div className="join-row" key={r.id}>
              <span>
                <strong>{r.orgName}</strong> ·{' '}
                {r.status === 'PENDING' ? (
                  <span className="join-tag join-tag--wait">Đang chờ duyệt</span>
                ) : (
                  <span className="join-tag join-tag--no">Bị từ chối</span>
                )}
              </span>
              {r.status === 'PENDING' && (
                <button
                  className="btn-outline"
                  disabled={busyId === r.id}
                  onClick={() => void act(r.id, () => cancelJoinRequest(r.id))}
                >
                  Hủy yêu cầu
                </button>
              )}
            </div>
          ))}
          <p className="join-hint">
            Khi được duyệt, bạn sẽ thấy tổ chức xuất hiện sau khi{' '}
            <button
              type="button"
              className="join-link"
              onClick={() => {
                reload();
                onJoined?.();
              }}
            >
              tải lại
            </button>
            .
          </p>
        </section>
      )}

      <section className="join-section">
        <h3>Xin tham gia bằng mã tổ chức</h3>
        <p className="join-hint">Quét mã QR của tổ chức (mở bằng điện thoại) hoặc nhập mã do quản lý cung cấp.</p>
        <button type="button" className="btn-outline join-scan-btn" onClick={() => setScanning(true)}>
          <ScanLine size={16} /> Quét QR bằng camera
        </button>
        <form onSubmit={handleSend} className="join-form">
          <label>
            Mã tổ chức
            <input
              className="input"
              value={code}
              maxLength={CODE_LEN + 4}
              onChange={(e) => setCode(normalize(e.target.value))}
              autoComplete="off"
            />
          </label>
          {orgName && (
            <div className="join-found">
              Tổ chức: <strong>{orgName}</strong>
            </div>
          )}
          {codeError && <div className="join-err">{codeError}</div>}
          <label>
            Họ và tên của bạn
            <input className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={100} />
          </label>
          <label>
            Lời nhắn (không bắt buộc)
            <input
              className="input"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={300}
            />
          </label>
          {error && (
            <div className="join-err" role="alert">
              {error}
            </div>
          )}
          {info && (
            <div className="join-ok" role="status">
              {info}
            </div>
          )}
          <button className="btn-primary btn-primary--inline" type="submit" disabled={sending}>
            {sending ? 'Đang gửi...' : 'Gửi yêu cầu tham gia'}
          </button>
        </form>
      </section>
    </div>
  );
}
