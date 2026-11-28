import { useEffect, useRef, useState } from 'react';

// Khai báo tối thiểu kiểu của thư viện Google (do script của Google tự thêm vào window)
type GoogleCredentialResponse = { credential?: string };

type GoogleIdApi = {
  initialize: (config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
  }) => void;
  renderButton: (element: HTMLElement, options: Record<string, unknown>) => void;
};

declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdApi } };
  }
}

const SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
let scriptPromise: Promise<void> | null = null;

// Nạp script của Google đúng một lần cho cả ứng dụng
function loadScript(): Promise<void> {
  if (!scriptPromise) {
    scriptPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        scriptPromise = null; // cho phép thử lại lần sau
        reject(new Error('Không tải được script của Google'));
      };
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

type Props = {
  // Được gọi khi Google trả về "credential" (một token chứng minh danh tính)
  onCredential: (credential: string) => void;
};

export default function GoogleSignInButton({ onCredential }: Props) {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
  const containerRef = useRef<HTMLDivElement>(null);
  const callbackRef = useRef(onCredential);
  const [failed, setFailed] = useState(false);

  // Luôn dùng hàm xử lý mới nhất mà không phải khởi tạo lại nút
  useEffect(() => {
    callbackRef.current = onCredential;
  }, [onCredential]);

  useEffect(() => {
    if (!clientId) return;
    let cancelled = false;

    loadScript()
      .then(() => {
        const container = containerRef.current;
        if (cancelled || !container || !window.google) return;

        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: (response) => {
            if (response.credential) callbackRef.current(response.credential);
          },
        });
        window.google.accounts.id.renderButton(container, {
          theme: 'outline',
          size: 'large',
          text: 'signin_with',
          locale: 'vi',
          width: Math.min(320, Math.floor(container.clientWidth) || 280),
        });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, [clientId]);

  // Chưa cấu hình Client ID thì không hiện nút
  if (!clientId) return null;

  return (
    <>
      <div ref={containerRef} className="google-btn" />
      {failed && (
        <div className="field-hint">
          Không tải được nút đăng nhập Google. Hãy kiểm tra kết nối mạng rồi tải lại trang.
        </div>
      )}
    </>
  );
}