import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { apiFetch } from '../api/http';
import { useOrg } from '../org/useOrg';
import CreateOrgModal from './CreateOrgModal';
import JoinPanel from './JoinPanel';
import { getMyJoin } from '../api/join';

type StatusItem = {
  id: string;
  status: string;
  kind: string | null;
  suspendedReason: string | null;
  plan: string;
  daysLeft: number | null;
};
type Info = {
  orgId: string;
  blocked: boolean;
  kind: string | null;
  reason: string | null;
  plan: string;
  daysLeft: number | null;
};

// Các trang vẫn vào được khi tổ chức bị khóa/hết hạn (để gia hạn, liên hệ)
const ALLOWED_WHEN_BLOCKED = ['/billing', '/support'];

export default function OrgGate({ children }: { children: ReactNode }) {
  const { current, orgs, loading, selectOrg, reload } = useOrg();
  const [creating, setCreating] = useState(false);
  const [inviteCount, setInviteCount] = useState(0);
  const { pathname } = useLocation();
  const orgId = current?.id ?? null;
  const [info, setInfo] = useState<Info | null>(null);

  useEffect(() => {
    if (!orgId) return;
    let cancelled = false;
    apiFetch<{ orgs: StatusItem[] }>('/orgs/mine/status')
      .then(({ orgs }) => {
        if (cancelled) return;
        const item = orgs.find((o) => o.id === orgId);
        setInfo({
          orgId,
          blocked: item?.status === 'SUSPENDED',
          kind: item?.kind ?? null,
          reason: item?.suspendedReason ?? null,
          plan: item?.plan ?? 'FREE',
          daysLeft: item?.daysLeft ?? null,
        });
      })
      .catch(() => {
        if (!cancelled) {
          setInfo({ orgId, blocked: false, kind: null, reason: null, plan: 'FREE', daysLeft: null });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [orgId]);

  // Có lời mời tham gia tổ chức khác thì nhắc ở đầu trang
  useEffect(() => {
    const controller = new AbortController();
    getMyJoin(controller.signal)
      .then((d) => setInviteCount(d.invites.length))
      .catch(() => setInviteCount(0));
    return () => controller.abort();
  }, [orgId]);

  // Trang xin tham gia (mở từ mã QR) dùng được cả khi chưa có tổ chức
  if (pathname === '/join') return <>{children}</>;

  // Chưa thuộc tổ chức nào: báo rõ, gợi ý tham gia tổ chức có sẵn hoặc tự tạo tổ chức mới
  if (!loading && orgs.length === 0) {
    return (
      <div className="no-org">
        <div className="no-org-head">
          <h2>Tài khoản của bạn chưa thuộc tổ chức nào</h2>
          <p>Hãy tham gia tổ chức của công ty bạn, hoặc tự tạo tổ chức mới của riêng mình.</p>
        </div>
        <div className="no-org-grid">
          <JoinPanel />
          <section className="no-org-create">
            <h3>Hoặc tạo tổ chức mới</h3>
            <p>Bạn sẽ là chủ sở hữu, có thể thêm phòng ban, nhân viên và duyệt người xin tham gia.</p>
            <button className="btn-primary btn-primary--inline" onClick={() => setCreating(true)}>
              Tạo tổ chức mới
            </button>
          </section>
        </div>
        {creating && (
          <CreateOrgModal
            onClose={() => setCreating(false)}
            onCreated={(id) => {
              setCreating(false);
              selectOrg(id);
              reload();
            }}
          />
        )}
      </div>
    );
  }

  if (orgId && (!info || info.orgId !== orgId)) {
    return <div className="page-loading">Đang tải...</div>;
  }

  if (orgId && info?.blocked && !ALLOWED_WHEN_BLOCKED.includes(pathname)) {
    const expired = info.kind === 'EXPIRED';
    return (
      <div className="empty-state">
        <h2>{expired ? 'Tổ chức đã hết hạn sử dụng' : 'Tổ chức đã bị tạm khóa'}</h2>
        {expired ? (
          <p>Vui lòng gia hạn để tiếp tục sử dụng. Dữ liệu của bạn vẫn được giữ nguyên.</p>
        ) : (
          <>
            <p>Tổ chức này tạm thời không thể sử dụng.</p>
            {info.reason && <p>Lý do: {info.reason}</p>}
          </>
        )}
        {current?.isOwner && (
          <p>
            {expired && <Link to="/billing">Đến trang gói và thanh toán</Link>}
            {expired && ' · '}
            <Link to="/support">Liên hệ hỗ trợ</Link>
          </p>
        )}
      </div>
    );
  }

  // Sắp hết hạn: nhắc chủ sở hữu ở đầu mọi trang
  const showWarning =
    !!current?.isOwner &&
    !info?.blocked &&
    info?.plan !== 'FREE' &&
    info?.daysLeft !== null &&
    info?.daysLeft !== undefined &&
    info.daysLeft <= 7;

  return (
    <>
      {inviteCount > 0 && (
        <div className="banner-warn">
          <span>
            Bạn có <strong>{inviteCount} lời mời</strong> tham gia tổ chức.
          </span>
          <Link to="/join">Xem lời mời</Link>
        </div>
      )}
      {showWarning && info && (
        <div className="banner-warn">
          <span>
            {info.plan === 'TRIAL' ? 'Thời gian dùng thử' : 'Gói sử dụng'} còn{' '}
            <strong>{Math.max(info.daysLeft ?? 0, 0)} ngày</strong>. Hết hạn mà chưa gia hạn, tổ chức sẽ bị khóa.
          </span>
          <Link to="/billing">Gia hạn ngay</Link>
        </div>
      )}
      {children}
    </>
  );
}