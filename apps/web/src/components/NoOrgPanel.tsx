import { useState } from 'react';
import { useOrg } from '../org/useOrg';
import CreateOrgModal from './CreateOrgModal';
import JoinPanel from './JoinPanel';

// Gợi ý cho người dùng chưa thuộc tổ chức nào: xin tham gia tổ chức có sẵn hoặc tự tạo tổ chức mới
export default function NoOrgPanel({ showHead = true }: { showHead?: boolean }) {
  const { selectOrg, reload } = useOrg();
  const [creating, setCreating] = useState(false);

  return (
    <div className="no-org">
      {showHead && (
        <div className="no-org-head">
          <h2>Tài khoản của bạn chưa thuộc tổ chức nào</h2>
          <p>Hãy tham gia tổ chức của công ty bạn, hoặc tự tạo tổ chức mới của riêng mình.</p>
        </div>
      )}
      <div className="no-org-grid">
        <JoinPanel />
        <section className="no-org-create">
          <h3>Hoặc tạo tổ chức mới</h3>
          <p>Bạn sẽ là chủ sở hữu, có thể thêm phòng ban, nhân viên và duyệt người xin tham gia.</p>
          <button className="btn-primary btn-primary--inline" onClick={() => setCreating(true)}>
            Tạo tổ chức mới
          </button>
        </section>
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
