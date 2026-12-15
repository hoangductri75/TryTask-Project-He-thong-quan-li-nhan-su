import type { ReactNode } from 'react';
import './PersonLink.css';

// Tên hoặc ảnh đại diện của một người: bấm vào thì mở hồ sơ người đó (PersonModalHost lắng nghe sự kiện này).
// id là mã nhân viên hoặc mã tài khoản đều được.
export function openPerson(id: string) {
  window.dispatchEvent(new CustomEvent('trytask:open-person', { detail: { id } }));
}

type Props = { id: string | null | undefined; children: ReactNode; className?: string };

export default function PersonLink({ id, children, className }: Props) {
  if (!id) return <>{children}</>;
  return (
    <button
      type="button"
      className={`person-link ${className ?? ''}`}
      onClick={(e) => {
        e.stopPropagation();
        openPerson(id);
      }}
    >
      {children}
    </button>
  );
}
