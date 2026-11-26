const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export type Role = 'ADMIN' | 'HR' | 'MANAGER' | 'EMPLOYEE';

export type AuthUser = {
  id: string;
  email: string;
  role: Role;
};

export type LoginResult = {
  accessToken: string;
  user: AuthUser;
};

// Gọi POST /auth/login. Thành công thì trả dữ liệu, thất bại thì ném lỗi có câu thông báo dễ hiểu.
export async function login(email: string, password: string): Promise<LoginResult> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
  } catch {
    throw new Error('Không kết nối được tới máy chủ. Vui lòng thử lại sau.');
  }

  if (res.status === 401) throw new Error('Email hoặc mật khẩu không đúng.');
  if (res.status === 429) throw new Error('Bạn thử quá nhiều lần. Vui lòng đợi 1 phút rồi thử lại.');
  if (!res.ok) throw new Error('Không thể đăng nhập lúc này. Vui lòng thử lại.');

  return res.json();
}