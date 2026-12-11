import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { apiFetch } from '../api/http';
import { useOrg } from '../org/useOrg';

type StatusItem = { id: string; status: string; suspendedReason: string | null };
type Info = { orgId: string; suspended: boolean; reason: string | null };

// Nếu tổ chức đang chọn bị chủ ứng dụng khóa thì thay nội dung bằng thông báo
export default function OrgGate({ children }: { children: ReactNode }) {
  const { current } = useOrg();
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
          suspended: item?.status === 'SUSPENDED',
          reason: item?.suspendedReason ?? null,
        });
      })
      .catch(() => {
        if (!cancelled) setInfo({ orgId, suspended: false, reason: null });
      });
    return () => {
      cancelled = true;
    };
  }, [orgId]);

  if (orgId && (!info || info.orgId !== orgId)) {
    return <div className="page-loading">Đang tải...</div>;
  }

  if (orgId && info?.suspended) {
    return (
      <div className="empty-state">
        <h2>Tổ chức đã bị tạm khóa</h2>
        <p>Tổ chức này tạm thời không thể sử dụng. Vui lòng liên hệ bên cung cấp ứng dụng.</p>
        {info.reason && <p>Lý do: {info.reason}</p>}
      </div>
    );
  }

  return <>{children}</>;
}