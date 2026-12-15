import { useState } from 'react';
import { leaveAsOwner, listMembers, removeMember } from '../api/orgs';
import type { OrgMember } from '../api/orgs';
import { useAuth } from '../auth/useAuth';
import { useOrg } from '../org/useOrg';
import { orgErrorText } from '../utils/orgErrors';
import ConfirmDialog from './ConfirmDialog';

// Nút "Rời tổ chức" cho mọi thành viên. Chủ sở hữu phải chọn người kế nhiệm trước khi rời.
export default function LeaveOrgControl() {
  const { user } = useAuth();
  const { current, reload } = useOrg();
  const [open, setOpen] = useState(false);
  const [others, setOthers] = useState<OrgMember[]>([]);
  const [successorId, setSuccessorId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!current || !user) return null;
  const isOwner = current.isOwner;

  const openDialog = async () => {
    setError(null);
    setSuccessorId('');
    setOpen(true);
    if (isOwner) {
      try {
        const members = await listMembers(current.id);
        setOthers(members.filter((m) => m.userId !== user.id));
      } catch (err) {
        setError(orgErrorText(err));
      }
    }
  };

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      if (isOwner) await leaveAsOwner(current.id, successorId);
      else await removeMember(current.id, user.id);
      setOpen(false);
      reload();
    } catch (err) {
      setError(orgErrorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="leave-org">
      <button className="btn-outline btn-outline--danger" onClick={() => void openDialog()}>
        Rời tổ chức
      </button>

      {open && (
        <ConfirmDialog
          title="Rời khỏi tổ chức?"
          danger
          confirmText="Rời tổ chức"
          busy={busy || (isOwner && !successorId)}
          onCancel={() => setOpen(false)}
          onConfirm={() => void confirm()}
        >
          {isOwner ? (
            <>
              <p>Bạn đang là chủ sở hữu. Hãy chọn người sẽ trở thành chủ sở hữu mới trước khi rời; việc này không hoàn tác được.</p>
              {others.length === 0 ? (
                <p>Tổ chức chưa có thành viên nào khác. Hãy mời hoặc duyệt người khác tham gia rồi quay lại.</p>
              ) : (
                <select
                  className="select"
                  aria-label="Chủ sở hữu mới"
                  value={successorId}
                  onChange={(e) => setSuccessorId(e.target.value)}
                >
                  <option value="">Chọn chủ sở hữu mới...</option>
                  {others.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.name ?? m.email} ({m.email})
                    </option>
                  ))}
                </select>
              )}
            </>
          ) : (
            <p>
              Bạn sẽ rời khỏi <strong>{current.name}</strong> và không còn truy cập được dữ liệu của tổ chức này.
            </p>
          )}
          {error && <p className="join-err">{error}</p>}
        </ConfirmDialog>
      )}
    </section>
  );
}
