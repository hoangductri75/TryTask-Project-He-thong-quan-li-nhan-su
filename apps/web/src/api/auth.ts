export const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export type Role = 'ADMIN' | 'HR' | 'MANAGER' | 'EMPLOYEE';

export type AuthUser = {
  id: string;
  email: string;
  role: Role;
  isPlatformAdmin?: boolean;
};

export type LoginResult = {
  accessToken: string;
  user: AuthUser;
};

// Lỗi riêng cho trường hợp tài khoản tự đăng ký chưa xác minh email (để giao diện gợi ý gửi lại thư)
export class UnverifiedEmailError extends Error {
  constructor() {
    super('Email chưa được xác minh. Hãy kiểm tra hộp thư của bạn.');
    this.name = 'UnverifiedEmailError';
  }
}

const TOO_MANY = 'Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.';
const NO_CONNECTION = 'Không kết nối được tới máy chủ. Vui lòng thử lại sau.';
const UNKNOWN = 'Đã xảy ra lỗi. Vui lòng thử lại.';

// Gửi một yêu cầu POST không cần đăng nhập (dùng cho các trang công khai)
async function postJson<T>(
  path: string,
  body: unknown,
): Promise<{ status: number; ok: boolean; data: T | null }> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'include', // để trình duyệt nhận cookie refresh token (khi đăng nhập)
    });
  } catch {
    throw new Error(NO_CONNECTION);
  }

  let data: T | null = null;
  try {
    data = (await res.json()) as T;
  } catch {
    // Không có nội dung JSON (ví dụ mã 204), bỏ qua
  }
  return { status: res.status, ok: res.ok, data };
}

// ===== Đăng nhập bằng email và mật khẩu =====
export async function login(email: string, password: string): Promise<LoginResult> {
  const { status, ok, data } = await postJson<LoginResult>('/auth/login', { email, password });

  if (status === 401) throw new Error('Email hoặc mật khẩu không đúng.');
  if (status === 403) throw new UnverifiedEmailError();
  if (status === 429) throw new Error('Bạn thử quá nhiều lần. Vui lòng đợi 1 phút rồi thử lại.');
  if (!ok || !data) throw new Error('Không thể đăng nhập lúc này. Vui lòng thử lại.');

  return data;
}

// ===== Đăng nhập bằng Google =====
export async function loginWithGoogle(credential: string): Promise<LoginResult> {
  const { status, ok, data } = await postJson<LoginResult>('/auth/google', { credential });

  if (status === 401) throw new Error('Đăng nhập Google không hợp lệ hoặc email Google chưa được xác minh.');
  if (status === 403) throw new Error('Tài khoản đã bị khóa.');
  if (status === 429) throw new Error(TOO_MANY);
  if (status === 503) throw new Error('Đăng nhập Google chưa được cấu hình.');
  if (!ok || !data) throw new Error('Không thể đăng nhập bằng Google lúc này.');

  return data;
}

// ===== Đăng ký bằng email: luôn nhận câu trả lời chung, không lộ email nào đã tồn tại =====
export async function registerAccount(email: string, password: string): Promise<void> {
  const { status, ok } = await postJson<unknown>('/auth/register', { email, password });

  if (status === 400) {
    throw new Error('Email hoặc mật khẩu không hợp lệ. Mật khẩu cần ít nhất 12 ký tự.');
  }
  if (status === 429) throw new Error(TOO_MANY);
  if (!ok) throw new Error(UNKNOWN);
}

// ===== Xác minh email bằng token trong liên kết =====
export async function verifyEmail(token: string): Promise<{ verified: boolean; linked: boolean }> {
  const { status, ok, data } = await postJson<{ verified: boolean; linked: boolean }>(
    '/auth/verify-email',
    { token },
  );

  if (status === 400) throw new Error('Liên kết không hợp lệ hoặc đã hết hạn.');
  if (status === 429) throw new Error(TOO_MANY);
  if (!ok || !data) throw new Error(UNKNOWN);

  return data;
}

// ===== Gửi lại thư xác minh =====
export async function resendVerification(email: string): Promise<void> {
  const { status, ok } = await postJson<unknown>('/auth/resend-verification', { email });

  if (status === 400) throw new Error('Email không hợp lệ.');
  if (status === 429) throw new Error(TOO_MANY);
  if (!ok) throw new Error(UNKNOWN);
}

// ===== Quên mật khẩu =====
export async function forgotPassword(email: string): Promise<void> {
  const { status, ok } = await postJson<unknown>('/auth/forgot-password', { email });

  if (status === 400) throw new Error('Email không hợp lệ.');
  if (status === 429) throw new Error(TOO_MANY);
  if (!ok) throw new Error(UNKNOWN);
}

// ===== Đặt lại mật khẩu bằng token trong liên kết =====
export async function resetPassword(token: string, password: string): Promise<void> {
  const { status, ok, data } = await postJson<{ issues?: unknown[] }>('/auth/reset-password', {
    token,
    password,
  });

  if (status === 400) {
    // Có "issues" nghĩa là mật khẩu mới không hợp lệ; không có nghĩa là liên kết sai hoặc hết hạn
    if (data?.issues) throw new Error('Mật khẩu mới cần ít nhất 12 ký tự.');
    throw new Error('Liên kết không hợp lệ hoặc đã hết hạn.');
  }
  if (status === 429) throw new Error(TOO_MANY);
  if (!ok) throw new Error(UNKNOWN);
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