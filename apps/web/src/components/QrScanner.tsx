import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import './QrScanner.css';

type Props = { onResult: (text: string) => void; onClose: () => void };

type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };

// Quét mã QR bằng camera của thiết bị. Dùng BarcodeDetector của trình duyệt nếu có,
// không có (iPhone/Safari) thì dùng thư viện jsqr.
export default function QrScanner({ onResult, onClose }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<{ kind: 'denied' | 'none' | 'other'; text: string } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let raf = 0;

    const run = async () => {
      setError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setError({
          kind: 'other',
          text: 'Trình duyệt này không hỗ trợ mở camera. Hãy dùng ứng dụng Camera của điện thoại để quét mã QR.',
        });
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
      } catch (err) {
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotFoundError' || name === 'OverconstrainedError') {
          setError({ kind: 'none', text: 'Thiết bị này không có camera. Hãy nhập mã tổ chức bằng tay hoặc dùng điện thoại.' });
        } else if (name === 'NotAllowedError' || name === 'SecurityError') {
          setError({ kind: 'denied', text: 'Trình duyệt chưa được phép dùng camera.' });
        } else {
          setError({ kind: 'other', text: 'Không mở được camera (có thể đang được ứng dụng khác sử dụng).' });
        }
        return;
      }
      if (stopped) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play().catch(() => undefined);

      const Native = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
      const native = Native ? new Native({ formats: ['qr_code'] }) : null;
      const jsQR = native ? null : (await import('jsqr')).default;
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });

      const tick = async () => {
        if (stopped) return;
        if (video.readyState >= 2 && video.videoWidth > 0) {
          try {
            let text: string | null = null;
            if (native) {
              const found = await native.detect(video);
              text = found[0]?.rawValue ?? null;
            } else if (jsQR && ctx) {
              const scale = Math.min(1, 640 / video.videoWidth);
              canvas.width = Math.round(video.videoWidth * scale);
              canvas.height = Math.round(video.videoHeight * scale);
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
              text = jsQR(img.data, img.width, img.height)?.data ?? null;
            }
            if (text) {
              stopped = true;
              onResult(text);
              return;
            }
          } catch {
            // khung hình lỗi thì bỏ qua, quét tiếp khung sau
          }
        }
        raf = requestAnimationFrame(() => void tick());
      };
      void tick();
    };

    void run();
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onResult, attempt]);

  return (
    <div className="qr-scan" role="dialog" aria-modal="true" aria-label="Quét mã QR">
      <div className="qr-scan-head">
        <strong>Quét mã QR của tổ chức</strong>
        <button type="button" aria-label="Đóng" onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      {error ? (
        <div className="qr-scan-error">
          <p>{error.text}</p>
          {error.kind === 'denied' && (
            <ol>
              <li>
                Bấm biểu tượng <strong>ổ khóa</strong> (hoặc biểu tượng camera bị gạch chéo) bên trái địa chỉ trang, ở thanh
                địa chỉ phía trên.
              </li>
              <li>
                Chọn <strong>Camera</strong> rồi đổi sang <strong>Cho phép</strong>.
              </li>
              <li>
                Trên iPhone: <strong>Cài đặt</strong> → <strong>Safari</strong> → <strong>Camera</strong> → chọn{' '}
                <strong>Cho phép</strong> (hoặc Hỏi).
              </li>
            </ol>
          )}
          {error.kind !== 'none' && (
            <button type="button" className="btn-primary btn-primary--inline" onClick={() => setAttempt((n) => n + 1)}>
              Thử lại
            </button>
          )}
        </div>
      ) : (
        <div className="qr-scan-view">
          <video ref={videoRef} playsInline muted />
          <span className="qr-scan-frame" />
        </div>
      )}
    </div>
  );
}
