import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Copy, MessageSquare, Share2, X } from 'lucide-react';
import { isAbortError } from '../api/http';
import { fileUrl, getPerson } from '../api/profile';
import type { Person } from '../api/profile';
import { useAuth } from '../auth/useAuth';
import { statusLabels } from '../utils/format';
import Avatar from './Avatar';
import NationalIdField from './NationalIdField';
import './PersonModal.css';

type Props = { personId: string; onClose: () => void };

// Hộp xem hồ sơ liên hệ của một đồng nghiệp (ảnh bìa, ảnh đại diện, thông tin liên hệ)
export default function PersonModal({ personId, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [person, setPerson] = useState<Person | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { user } = useAuth();
  const [sharing, setSharing] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getPerson(personId, controller.signal)
      .then(setPerson)
      .catch((err: unknown) => {
        if (!isAbortError(err)) setError('Không tải được hồ sơ.');
      });
    return () => controller.abort();
  }, [personId]);

  const cover = fileUrl(person?.coverUrl);
  const link = `${window.location.origin}/org-chart?person=${person?.id ?? personId}`;
  const canChat = !!person?.userId && person.userId !== user?.id;

  const startChat = () => {
    if (!person?.userId) return;
    window.dispatchEvent(new CustomEvent('trytask:open-chat', { detail: { userId: person.userId } }));
    dialogRef.current?.close();
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Sao chép liên kết hồ sơ:', link);
    }
  };

  // Tải mã QR về dạng ảnh PNG
  const downloadQr = () => {
    const svg = document.getElementById('person-qr-svg');
    if (!svg || !person) return;
    const xml = new XMLSerializer().serializeToString(svg);
    const img = new Image();
    img.onload = () => {
      const size = 640;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(img, 0, 0, size, size);
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `qr-ho-so-${person.employeeCode}.png`;
      a.click();
    };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
  };

  return (
    <dialog
      ref={dialogRef}
      className="modal modal--small"
      aria-label="Hồ sơ nhân viên"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) dialogRef.current?.close();
      }}
    >
      <div className="modal-card person-card">
        <button type="button" className="icon-btn person-close" aria-label="Đóng" onClick={() => dialogRef.current?.close()}>
          <X size={18} />
        </button>
        {error && <div className="alert-error" role="alert">{error}</div>}
        {!person && !error && <div className="empty-state">Đang tải...</div>}
        {person && (
          <>
            <div className="person-cover" style={cover ? { backgroundImage: `url(${cover})` } : undefined} />
            <div className="person-body">
              <div className="person-avatar">
                <Avatar name={person.fullName} url={person.avatarUrl} size={84} />
              </div>
              <h2>{person.fullName}</h2>
              <p className="person-sub">
                {[person.position?.title, person.department?.name].filter(Boolean).join(' · ') || person.employeeCode}
              </p>
              <div className="person-actions">
                {canChat && (
                  <button type="button" className="btn-primary btn-primary--inline" onClick={startChat}>
                    <MessageSquare size={16} aria-hidden="true" /> Nhắn tin
                  </button>
                )}
                <button type="button" className="btn-outline person-share-btn" onClick={() => setSharing((v) => !v)} aria-expanded={sharing}>
                  <Share2 size={16} aria-hidden="true" /> Chia sẻ hồ sơ
                </button>
              </div>

              {sharing && (
                <div className="person-share">
                  <QRCodeSVG id="person-qr-svg" value={link} size={160} marginSize={2} />
                  <div className="person-share-link">
                    <input className="input" readOnly value={link} aria-label="Liên kết hồ sơ" onFocus={(e) => e.currentTarget.select()} />
                    <div className="person-share-actions">
                      <button type="button" className="btn-outline" onClick={() => void copyLink()}>
                        <Copy size={14} aria-hidden="true" /> {copied ? 'Đã sao chép' : 'Sao chép liên kết'}
                      </button>
                      <button type="button" className="btn-outline" onClick={downloadQr}>
                        Tải mã QR
                      </button>
                    </div>
                    <small className="field-hint">Chỉ người đã đăng nhập và thuộc tổ chức này mới mở được.</small>
                  </div>
                </div>
              )}

              <dl className="person-list">
                <div><dt>Email</dt><dd><a href={`mailto:${person.email}`}>{person.email}</a></dd></div>
                <div><dt>Điện thoại</dt><dd>{person.phone ? <a href={`tel:${person.phone}`}>{person.phone}</a> : '—'}</dd></div>
                <div><dt>Mã nhân viên</dt><dd>{person.employeeCode}</dd></div>
                <div><dt>Quản lý trực tiếp</dt><dd>{person.manager?.fullName ?? '—'}</dd></div>
                <div><dt>CCCD</dt><dd><NationalIdField employeeId={person.id} masked={person.nationalIdMasked} /></dd></div>
                <div><dt>Trạng thái</dt><dd>{statusLabels[person.status]}</dd></div>
              </dl>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
