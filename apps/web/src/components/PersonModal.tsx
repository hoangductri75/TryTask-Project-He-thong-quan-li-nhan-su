import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { isAbortError } from '../api/http';
import { fileUrl, getPerson } from '../api/profile';
import type { Person } from '../api/profile';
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
