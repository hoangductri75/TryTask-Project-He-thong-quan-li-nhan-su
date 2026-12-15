import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Building2, Plus, UserPlus } from 'lucide-react';
import { useOrg } from '../../org/useOrg';
import CreateOrgModal from '../CreateOrgModal';
import './OrgSwitcher.css';

export default function OrgSwitcher() {
  const { orgs, current, selectOrg, reload } = useOrg();
  const [creating, setCreating] = useState(false);
  const [menu, setMenu] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  // Bấm ra ngoài hoặc nhấn Esc thì đóng menu
  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setMenu(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  return (
    <div className="org-switcher">
      {orgs.length > 0 && (
        <select
          className="select org-select"
          aria-label="Chọn tổ chức"
          value={current?.id ?? ''}
          onChange={(e) => selectOrg(e.target.value)}
        >
          {orgs.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      )}

      <div className="org-add-wrap" ref={boxRef}>
        <button
          className="icon-btn org-add-btn"
          aria-label="Thêm tổ chức"
          aria-expanded={menu}
          onClick={() => setMenu((v) => !v)}
        >
          <Plus size={18} strokeWidth={2.5} />
        </button>
        {menu && (
          <div className="org-add-menu" role="menu">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenu(false);
                navigate('/join');
              }}
            >
              <UserPlus size={16} />
              Tham gia tổ chức có sẵn
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenu(false);
                setCreating(true);
              }}
            >
              <Building2 size={16} />
              Tạo tổ chức mới
            </button>
          </div>
        )}
      </div>

      {creating && (
        <CreateOrgModal
          onClose={() => setCreating(false)}
          onCreated={(id) => {
            setCreating(false);
            selectOrg(id);
            reload();
          }}
        />
      )}
    </div>
  );
}
