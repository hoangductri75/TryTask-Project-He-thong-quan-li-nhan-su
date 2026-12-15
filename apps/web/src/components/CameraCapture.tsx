import { useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, X } from 'lucide-react';
import './CameraCapture.css';

type Props = { title?: string; onCapture: (dataUrl: string) => void; onClose: () => void };

const MAX_SIDE = 640;

// Chụp ảnh trực tiếp từ camera trước. Ảnh được thu nhỏ rồi trả về dạng JPEG (data URL).
export default function CameraCapture({ title = 'Chụp ảnh chấm công', onCapture, onClose }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [shot, setShot] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    setError(null);
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Trình duyệt này không hỗ trợ mở camera.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } },
          audio: false,
        });
      } catch (err) {
        const name = err instanceof DOMException ? err.name : '';
        setError(
          name === 'NotFoundError'
            ? 'Thiết bị không có camera.'
            : 'Chưa được phép dùng camera. Hãy bấm biểu tượng ổ khóa cạnh địa chỉ trang, chọn Camera rồi Cho phép (iPhone: Cài đặt → Safari → Camera).',
        );
        return;
      }
      if (stopped) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const v = videoRef.current;
      if (v) {
        v.srcObject = stream;
        await v.play().catch(() => undefined);
      }
    })();
    return () => {
      stopped = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [attempt]);

  const snap = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const scale = Math.min(1, MAX_SIDE / Math.max(v.videoWidth, v.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(v.videoWidth * scale);
    canvas.height = Math.round(v.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // Camera trước hiển thị như gương, ảnh lưu thì để đúng chiều thật
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    setShot(canvas.toDataURL('image/jpeg', 0.7));
  };

  return (
    <div className="cam-cap" role="dialog" aria-modal="true" aria-label={title}>
      <div className="cam-cap-head">
        <strong>{title}</strong>
        <button type="button" aria-label="Đóng" onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      {error ? (
        <div className="cam-cap-error">
          <p>{error}</p>
          <button type="button" className="btn-primary btn-primary--inline" onClick={() => setAttempt((n) => n + 1)}>
            Thử lại
          </button>
        </div>
      ) : (
        <>
          <div className="cam-cap-view">
            {shot ? <img src={shot} alt="Ảnh vừa chụp" /> : <video ref={videoRef} playsInline muted />}
          </div>
          <div className="cam-cap-actions">
            {shot ? (
              <>
                <button type="button" className="btn-outline cam-cap-light" onClick={() => setShot(null)}>
                  <RefreshCw size={16} /> Chụp lại
                </button>
                <button type="button" className="btn-primary btn-primary--inline" onClick={() => onCapture(shot)}>
                  Dùng ảnh này
                </button>
              </>
            ) : (
              <button type="button" className="cam-cap-shutter" aria-label="Chụp" onClick={snap}>
                <Camera size={26} />
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
