import { API_URL, refreshSession } from './auth';
import type { LoginResult } from './auth';

// Access token giữ trong biến này (bộ nhớ), không lưu localStorage
let accessToken: string | null = null;
let currentOrgId: string | null = null;

// OrgProvider báo tổ chức đang chọn; mọi request sau đó gửi kèm header X-Org-Id
export function setCurrentOrgId(id: string | null) {
  currentOrgId = id;
}
let sessionListener: ((session: LoginResult | null) => void) | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

// AuthProvider đăng ký hàm này để biết khi nào token được làm mới hoặc phiên đã hết hạn
export function setSessionListener(listener: ((session: LoginResult | null) => void) | null) {
  sessionListener = listener;
}

export type FieldIssue = { field: string; message: string };

// Lỗi từ API: có mã trạng thái (status) và câu thông báo tiếng Việt cho người dùng
export class ApiError extends Error {
  status: number;
  issues: FieldIssue[];
  serverMessage: string | null;

  constructor(
    status: number,
    message: string,
    issues: FieldIssue[] = [],
    serverMessage: string | null = null,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.issues = issues;
    this.serverMessage = serverMessage;
  }
}

export function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

function send(path: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers);
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }
  // Cho API biết đang làm việc trong tổ chức nào
  if (currentOrgId) {
    headers.set('X-Org-Id', currentOrgId);
  }
  // Chỉ khai báo JSON khi thật sự có nội dung gửi đi
  if (init.body !== undefined && init.body !== null && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(`${API_URL}${path}`, { ...init, headers, credentials: 'include' });
}

async function sendSafe(path: string, init: RequestInit): Promise<Response> {
  try {
    return await send(path, init);
  } catch (err) {
    if (isAbortError(err)) throw err; // request bị hủy chủ động, không phải lỗi mạng
    throw new ApiError(0, 'Không kết nối được tới máy chủ. Vui lòng thử lại sau.');
  }
}

const statusMessages: Record<number, string> = {
  400: 'Dữ liệu không hợp lệ.',
  401: 'Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.',
  403: 'Bạn không có quyền thực hiện thao tác này.',
  404: 'Không tìm thấy dữ liệu.',
  409: 'Dữ liệu bị trùng hoặc xung đột.',
  429: 'Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.',
};

async function toApiError(res: Response): Promise<ApiError> {
  let body: { message?: string; issues?: FieldIssue[] } | null = null;
  try {
    body = await res.json();
  } catch {
    // Không có nội dung JSON, bỏ qua
  }

  const message =
    res.status >= 500
      ? 'Máy chủ đang gặp sự cố. Vui lòng thử lại sau.'
      : (statusMessages[res.status] ?? 'Đã xảy ra lỗi.');

  return new ApiError(res.status, message, body?.issues ?? [], body?.message ?? null);
}

// Gửi request; nếu access token hết hạn (401) thì làm mới MỘT lần rồi gọi lại
async function request(path: string, init: RequestInit): Promise<Response> {
  let res = await sendSafe(path, init);

  if (res.status === 401) {
    const session = await refreshSession();
    if (!session) {
      accessToken = null;
      sessionListener?.(null); // báo cho giao diện: phiên đã hết, chuyển về trang đăng nhập
      throw new ApiError(401, 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
    }
    accessToken = session.accessToken;
    sessionListener?.(session);
    res = await sendSafe(path, init);
  }

  return res;
}

// Mở một luồng dài (chat thời gian thực) kèm token đăng nhập; tự làm mới token khi hết hạn
export function apiRaw(path: string, init: RequestInit = {}): Promise<Response> {
  return request(path, init);
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await request(path, init);
  if (!res.ok) {
    throw await toApiError(res);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

// Tải một file (ví dụ bảng lương CSV) có kèm token đăng nhập
export async function apiDownload(path: string): Promise<Blob> {
  const res = await request(path, {});
  if (!res.ok) {
    throw await toApiError(res);
  }
  return res.blob();
}