import { useEffect, useState } from 'react';
import { Image as ImageIcon, X } from 'lucide-react';
import { getPhotoBlob } from '../api/attendance';
import './CameraCapture.css';

type Props = { photoId: string | null; label: string };

// Nút "ảnh" mở ảnh chấm công lớn. Ảnh chỉ tải khi bấm (cần đăng nhập) và tự xóa sau 1 tháng.
export default function AttendancePhotoLink({ photoId, label }: Props) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !photoId) return;
    let objectUrl: string | null = null;
    let cancelled = false;
    setUrl(null);
    setError(null);
    getPhotoBlob(photoId)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setError('Không tải được ảnh (có thể đã hết hạn lưu trữ).');
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [open, photoId]);

  if (!photoId) return null;

  return (
    <>
      <button type="button" className="person-link" onClick={() => setOpen(true)} aria-label={`Xem ảnh ${label}`}>
        <ImageIcon size={14} /> {label}
      </button>
      {open && (
        <div className="cam-cap" role="dialog" aria-modal="true" onClick={() => setOpen(false)}>
          <div className="cam-cap-head">
            <strong>Ảnh {label}</strong>
            <button type="button" aria-label="Đóng" onClick={() => setOpen(false)}>
              <X size={20} />
            </button>
          </div>
          <div className="cam-cap-view">
            {url && <img src={url} alt={`Ảnh ${label}`} />}
            {error && <p>{error}</p>}
            {!url && !error && <p>Đang tải ảnh...</p>}
          </div>
        </div>
      )}
    </>
  );
}
