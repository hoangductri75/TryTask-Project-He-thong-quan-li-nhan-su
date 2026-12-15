import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { apiFetch } from '../api/http';
import { useOrg } from '../org/useOrg';
import NoOrgPanel from './NoOrgPanel';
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

// Tiêu đề từng trang, hiện phía trên lời gợi ý khi người dùng chưa thuộc tổ chức nào
const PAGE_TITLES: Record<string, { title: string; sub: string }> = {
  '/me': { title: 'Hồ sơ của tôi', sub: 'Thông tin nhân sự gắn với tài khoản của bạn' },
  '/payslips': { title: 'Lương của tôi', sub: 'Thu nhập tháng này và lịch sử các tháng trước' },
  '/attendance': { title: 'Chấm công', sub: 'Vào ca, ra ca và theo dõi lịch sử chấm công của bạn' },
  '/leave': { title: 'Nghỉ phép', sub: 'Số ngày phép của bạn và các yêu cầu nghỉ' },
  '/tasks': { title: 'Công việc', sub: 'Giao việc, theo dõi tiến độ và trao đổi' },
  '/org-chart': { title: 'Sơ đồ tổ chức', sub: 'Cấu trúc quản lý trực tiếp của công ty' },
};

// Các trang vẫn vào được khi tổ chức bị khóa/hết hạn (để gia hạn, liên hệ)
const ALLOWED_WHEN_BLOCKED = ['/billing', '/support'];

export default function OrgGate({ children }: { children: ReactNode }) {
  const { current, orgs, loading } = useOrg();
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

  // Chưa thuộc tổ chức nào: gợi ý tham gia hoặc tạo tổ chức. Trang Tổng quan tự hiển thị gợi ý này dưới lời chào.
  if (!loading && orgs.length === 0) {
    if (pathname === '/dashboard') return <>{children}</>;
    const head = PAGE_TITLES[pathname];
    return (
      <>
        {head && (
          <div className="page-header">
            <h1>{head.title}</h1>
            <p>{head.sub}</p>
          </div>
        )}
        <NoOrgPanel />
      </>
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