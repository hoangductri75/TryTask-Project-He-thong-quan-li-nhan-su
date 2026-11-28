export const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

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

// ===== Đăng nhập =====
export async function login(email: string, password: string): Promise<LoginResult> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
      credentials: 'include', // để trình duyệt nhận cookie refresh token từ Backend
    });
  } catch {
    throw new Error('Không kết nối được tới máy chủ. Vui lòng thử lại sau.');
  }

  if (res.status === 401) throw new Error('Email hoặc mật khẩu không đúng.');
  if (res.status === 429) throw new Error('Bạn thử quá nhiều lần. Vui lòng đợi 1 phút rồi thử lại.');
  if (!res.ok) throw new Error('Không thể đăng nhập lúc này. Vui lòng thử lại.');

  return res.json();
}

// ===== Khôi phục phiên đăng nhập bằng cookie refresh token =====
// Trả về null nếu không có phiên hợp lệ (chưa đăng nhập hoặc đã hết hạn).
async function requestRefresh(): Promise<LoginResult | null> {
  try {
    // Không có body và không có Content-Type: Backend không cần nội dung gì
    const res = await fetch(`${API_URL}/auth/refresh`, {
      method: 'POST',
      credentials: 'include', // gửi kèm cookie refresh_token
    });
    if (!res.ok) return null;
    return (await res.json()) as LoginResult;
  } catch {
    return null;
  }
}

// Nếu có hai nơi cùng gọi refresh một lúc thì dùng CHUNG một lần gọi.
// Lý do: mỗi lần refresh đổi (xoay vòng) token, gọi song song sẽ làm một lần bị từ chối.
// (Ở chế độ phát triển, React cố ý chạy useEffect hai lần nên tình huống này có thật.)
let inFlightRefresh: Promise<LoginResult | null> | null = null;

export function refreshSession(): Promise<LoginResult | null> {
  if (!inFlightRefresh) {
    inFlightRefresh = requestRefresh().finally(() => {
      inFlightRefresh = null;
    });
  }
  return inFlightRefresh;
}

// ===== Đăng xuất: báo Backend thu hồi phiên và xóa cookie =====
export async function logout(): Promise<void> {
  try {
    await fetch(`${API_URL}/auth/logout`, {
      method: 'POST',
      credentials: 'include',
    });
  } catch {
    // Dù không báo được Backend, giao diện vẫn đăng xuất ở phía người dùng
  }
}