import { useEffect, useState } from 'react';
import { FileText, UserMinus, UserPlus, X } from 'lucide-react';
import type { ChatMessage } from '../../api/chat';
import { useAuth } from '../../auth/useAuth';
import { useOrg } from '../../org/useOrg';
import Avatar from '../Avatar';
import ConfirmDialog from '../ConfirmDialog';
import { FileView, timeText } from './MessageItem';
import PersonLink from '../PersonLink';
import type { useChatController } from './useChatController';

type Controller = ReturnType<typeof useChatController>;

// Cột thông tin bên phải: thành viên, quản lý nhóm, ảnh và tệp đã gửi
export default function InfoPanel({ c, onClose }: { c: Controller; onClose: () => void }) {
  const { user } = useAuth();
  const { current } = useOrg();
  const conv = c.activeConv;
  const [files, setFiles] = useState<ChatMessage[]>([]);
  const [tab, setTab] = useState<'media' | 'docs'>('media');
  const [name, setName] = useState('');
  const [adding, setAdding] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<{ userId: string; name: string } | null>(null);
  const { loadFiles, loadPeople } = c;

  useEffect(() => {
    if (!conv) return;
    setName(conv.name);
    let cancelled = false;
    void loadFiles().then((f) => {
      if (!cancelled) setFiles(f);
    });
    return () => {
      cancelled = true;
    };
    // Tải lại khi đổi hội thoại hoặc có tin mới
  }, [conv?.id, c.messages.length, loadFiles]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!conv || !user) return null;
  const isGroup = conv.type === 'GROUP';
  const canManage = isGroup && (conv.createdById === user.id || !!current?.isOwner);
  const media = files.filter((f) => f.file && (f.file.type.startsWith('image/') || f.file.type.startsWith('video/')));
  const docs = files.filter((f) => f.file && !f.file.type.startsWith('image/') && !f.file.type.startsWith('video/'));
  const memberIds = new Set([user.id, ...conv.members.map((m) => m.userId)]);
  const candidates = c.people.filter((p) => !memberIds.has(p.userId));

  return (
    <aside className="chat-info" aria-label="Thông tin hội thoại">
      <div className="chat-info-head">
        <strong>Thông tin</strong>
        <button type="button" aria-label="Đóng" onClick={onClose}>
          <X size={18} />
        </button>
      </div>

      <div className="chat-info-body">
        <div className="chat-info-title">
          <Avatar name={conv.name} url={conv.avatarUrl} size={64} />
          {canManage ? (
            <form
              className="chat-rename"
              onSubmit={(e) => {
                e.preventDefault();
                if (name.trim() && name.trim() !== conv.name) void c.rename(name.trim());
              }}
            >
              <input className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} aria-label="Tên nhóm" />
              <button type="submit" className="btn-outline">
                Đổi tên
              </button>
            </form>
          ) : (
            <strong>{conv.name}</strong>
          )}
        </div>

        {isGroup && (
          <section>
            <div className="chat-section-title">
              Thành viên ({conv.memberCount})
              {canManage && (
                <button
                  type="button"
                  className="chat-link"
                  onClick={() => {
                    setAdding((v) => !v);
                    void loadPeople();
                  }}
                >
                  <UserPlus size={14} /> Thêm
                </button>
              )}
            </div>
            {adding && (
              <div className="chat-add-list">
                {candidates.length === 0 && <div className="chat-empty">Không còn ai để thêm.</div>}
                {candidates.map((p) => (
                  <button key={p.userId} type="button" onClick={() => void c.addMembers([p.userId])}>
                    <Avatar name={p.name} url={p.avatarUrl} size={28} /> {p.name}
                  </button>
                ))}
              </div>
            )}
            <div className="chat-members">
              <div className="chat-member">
                <Avatar name={user.email} size={28} /> <span>Bạn</span>
              </div>
              {conv.members.map((m) => (
                <div key={m.userId} className="chat-member">
                  <PersonLink id={m.userId}>
                    <Avatar name={m.name} url={m.avatarUrl} size={28} />
                    <span>{m.name}</span>
                  </PersonLink>
                  {m.userId === conv.createdById && <small>Trưởng nhóm</small>}
                  {canManage && m.userId !== conv.createdById && (
                    <button
                      type="button"
                      aria-label={`Xóa ${m.name} khỏi nhóm`}
                      title="Xóa khỏi nhóm"
                      onClick={() => setRemoveTarget({ userId: m.userId, name: m.name })}
                    >
                      <UserMinus size={15} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        <section>
          <div className="chat-tabs">
            <button type="button" className={tab === 'media' ? 'is-active' : ''} onClick={() => setTab('media')}>
              Ảnh/Video ({media.length})
            </button>
            <button type="button" className={tab === 'docs' ? 'is-active' : ''} onClick={() => setTab('docs')}>
              Tệp ({docs.length})
            </button>
          </div>
          {tab === 'media' && (
            <div className="chat-media-grid">
              {media.length === 0 && <div className="chat-empty">Chưa có ảnh hoặc video.</div>}
              {media.map((f) => (
                <FileView key={f.id} message={f} small />
              ))}
            </div>
          )}
          {tab === 'docs' && (
            <div className="chat-doc-list">
              {docs.length === 0 && <div className="chat-empty">Chưa có tệp nào.</div>}
              {docs.map((f) => (
                <div key={f.id} className="chat-doc-row">
                  <FileText size={16} />
                  <FileView message={f} />
                  <small>{timeText(f.createdAt)}</small>
                </div>
              ))}
            </div>
          )}
        </section>

        {isGroup && (
          <button type="button" className="btn-outline btn-outline--danger chat-leave" onClick={() => setConfirmLeave(true)}>
            Rời nhóm
          </button>
        )}
      </div>

      {confirmLeave && (
        <ConfirmDialog
          title="Rời nhóm?"
          danger
          confirmText="Rời nhóm"
          onCancel={() => setConfirmLeave(false)}
          onConfirm={() => {
            setConfirmLeave(false);
            void c.leave();
          }}
        >
          <p>Bạn sẽ không còn nhận được tin nhắn của nhóm &quot;{conv.name}&quot;.</p>
        </ConfirmDialog>
      )}
      {removeTarget && (
        <ConfirmDialog
          title="Xóa khỏi nhóm?"
          danger
          confirmText="Xóa"
          onCancel={() => setRemoveTarget(null)}
          onConfirm={() => {
            const id = removeTarget.userId;
            setRemoveTarget(null);
            void c.removeMember(id);
          }}
        >
          <p>{removeTarget.name} sẽ không còn thấy tin nhắn mới của nhóm này.</p>
        </ConfirmDialog>
      )}
    </aside>
  );
}
