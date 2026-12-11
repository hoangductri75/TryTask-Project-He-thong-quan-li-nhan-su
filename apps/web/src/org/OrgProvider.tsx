import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { isAbortError, setCurrentOrgId } from '../api/http';
import { listMyOrgs } from '../api/orgs';
import type { OrgSummary } from '../api/orgs';
import { useAuth } from '../auth/useAuth';
import { OrgContext } from './OrgContext';
import type { OrgContextValue } from './OrgContext';

const STORAGE_KEY = 'trytask.currentOrg';

// Chỉ nhớ MÃ tổ chức đang chọn (không phải dữ liệu nhạy cảm); quyền luôn lấy lại từ Backend
function readStored(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export default function OrgProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;

  const [orgs, setOrgs] = useState<OrgSummary[]>([]);
  const [loadedFor, setLoadedFor] = useState<string | null>(null); // đã tải cho người dùng nào
  const [selectedId, setSelectedId] = useState<string | null>(readStored);
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();

    listMyOrgs(controller.signal)
      .then((list) => {
        setOrgs(list);
        setLoadedFor(userId);
      })
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setOrgs([]);
        setLoadedFor(userId);
      });

    return () => controller.abort();
  }, [userId, reloadCount]);

  // Đổi người dùng thì không dùng danh sách của người trước
  const visible = userId !== null && loadedFor === userId ? orgs : [];
  const loading = userId !== null && loadedFor !== userId;

  const current =
    visible.find((o) => o.id === selectedId) ??
    visible.find((o) => o.isDefault) ??
    visible[0] ??
    null;

  // Đặt tổ chức hiện tại TRƯỚC khi các trang con gọi API (layout effect chạy trước useEffect)
  useLayoutEffect(() => {
    setCurrentOrgId(current?.id ?? null);
  }, [current?.id]);

  const selectOrg = useCallback((id: string) => {
    setSelectedId(id);
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch {
      // Không lưu được cũng không sao
    }
  }, []);

  const reload = useCallback(() => setReloadCount((c) => c + 1), []);

  const value = useMemo<OrgContextValue>(
    () => ({ orgs: visible, current, loading, selectOrg, reload }),
    [visible, current, loading, selectOrg, reload],
  );

  return <OrgContext.Provider value={value}>{children}</OrgContext.Provider>;
}