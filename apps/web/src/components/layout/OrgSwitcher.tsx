import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useOrg } from '../../org/useOrg';
import CreateOrgModal from '../CreateOrgModal';
import './OrgSwitcher.css';

export default function OrgSwitcher() {
  const { orgs, current, selectOrg, reload } = useOrg();
  const [creating, setCreating] = useState(false);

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

      <button
        className="icon-btn org-add-btn"
        aria-label="Tạo tổ chức mới"
        title="Tạo tổ chức mới"
        onClick={() => setCreating(true)}
      >
        <Plus size={18} strokeWidth={2.5} />
      </button>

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