import { createContext } from 'react';
import type { AuthUser } from '../api/auth';

// Những gì mọi component đều có thể đọc/dùng
export type AuthContextValue = {
  user: AuthUser | null; // null = chưa đăng nhập
  accessToken: string | null; // dùng khi gọi API dữ liệu
  checking: boolean; // true = đang kiểm tra phiên đăng nhập cũ khi mới mở trang
  signIn: (email: string, password: string) => Promise<void>;
  signInWithGoogle: (credential: string) => Promise<void>;
  signOut: () => Promise<void>;
};

export const AuthContext = createContext<AuthContextValue | null>(null);