import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { login, loginWithGoogle, logout, refreshSession } from '../api/auth';
import type { LoginResult } from '../api/auth';
import { setAccessToken, setSessionListener } from '../api/http';
import { AuthContext } from './AuthContext';
import type { AuthContextValue } from './AuthContext';

export default function AuthProvider({ children }: { children: ReactNode }) {
  // Thông tin đăng nhập (kèm access token) chỉ giữ trong bộ nhớ của trang
  const [session, setSession] = useState<LoginResult | null>(null);
  const [checking, setChecking] = useState(true);

  // Mọi thay đổi trạng thái đăng nhập đều đi qua hàm này:
  // vừa cập nhật giao diện, vừa cập nhật token dùng khi gọi API
  const applySession = useCallback((next: LoginResult | null) => {
    setAccessToken(next?.accessToken ?? null);
    setSession(next);
  }, []);

  // Khi bộ gọi API tự làm mới token (hoặc phiên hết hạn), cập nhật giao diện theo
  useEffect(() => {
    setSessionListener(applySession);
    return () => setSessionListener(null);
  }, [applySession]);

  // Khi mở trang: thử khôi phục phiên bằng cookie refresh token
  useEffect(() => {
    let cancelled = false;

    refreshSession().then((result) => {
      if (cancelled) return;
      applySession(result);
      setChecking(false);
    });

    return () => {
      cancelled = true;
    };
  }, [applySession]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const result = await login(email, password);
      applySession(result);
    },
    [applySession],
  );

  const signInWithGoogle = useCallback(
    async (credential: string) => {
      const result = await loginWithGoogle(credential);
      applySession(result);
    },
    [applySession],
  );

  const signOut = useCallback(async () => {
    await logout(); // báo Backend thu hồi phiên
    applySession(null);
  }, [applySession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: session?.user ?? null,
      accessToken: session?.accessToken ?? null,
      checking,
      signIn,
      signInWithGoogle,
      signOut,
    }),
    [session, checking, signIn, signInWithGoogle, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}