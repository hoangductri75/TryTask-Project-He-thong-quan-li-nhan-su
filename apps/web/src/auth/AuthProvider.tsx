import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { login, logout, refreshSession } from '../api/auth';
import type { LoginResult } from '../api/auth';
import { AuthContext } from './AuthContext';
import type { AuthContextValue } from './AuthContext';

export default function AuthProvider({ children }: { children: ReactNode }) {
  // Thông tin đăng nhập (kèm access token) chỉ giữ trong bộ nhớ của trang
  const [session, setSession] = useState<LoginResult | null>(null);
  const [checking, setChecking] = useState(true);

  // Khi mở trang: thử khôi phục phiên bằng cookie refresh token
  useEffect(() => {
    let cancelled = false;

    refreshSession().then((result) => {
      if (cancelled) return;
      setSession(result);
      setChecking(false);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const result = await login(email, password);
    setSession(result);
  }, []);

  const signOut = useCallback(async () => {
    await logout(); // báo Backend thu hồi phiên
    setSession(null);
  }, []);

  // useMemo: chỉ tạo lại đối tượng này khi dữ liệu thật sự đổi
  const value = useMemo<AuthContextValue>(
    () => ({
      user: session?.user ?? null,
      accessToken: session?.accessToken ?? null,
      checking,
      signIn,
      signOut,
    }),
    [session, checking, signIn, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
