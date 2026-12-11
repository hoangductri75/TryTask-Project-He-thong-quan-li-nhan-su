import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { apiFetch } from '../api/http';
import { useOrg } from '../org/useOrg';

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
  const { current } = useOrg();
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