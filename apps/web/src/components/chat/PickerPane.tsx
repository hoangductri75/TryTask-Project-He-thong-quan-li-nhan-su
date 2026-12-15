import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import Avatar from '../Avatar';
import type { useChatController } from './useChatController';

type Controller = ReturnType<typeof useChatController>;

// Chọn người để nhắn riêng, hoặc chọn nhiều người để tạo nhóm
export default function PickerPane({ c, mode, onBack }: { c: Controller; mode: 'new' | 'group'; onBack: () => void }) {
  const [search, setSearch] = useState('');
  const [groupName, setGroupName] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const { loadPeople } = c;

  useEffect(() => {
    void loadPeople();
  }, [loadPeople]);

  const filtered = c.people.filter((p) => p.name.toLowerCase().includes(search.trim().toLowerCase()));

  const submitGroup = async () => {
    if (groupName.trim() === '' || picked.size === 0) {
      c.setError('Nhập tên nhóm và chọn ít nhất một thành viên.');
      return;
    }
    if (await c.createGroupConv(groupName.trim(), [...picked])) onBack();
  };

  return (
    <>
      <div className="chat-head">
        <button type="button" aria-label="Quay lại" onClick={onBack}>
          <ArrowLeft size={18} />
        </button>
        <strong>{mode === 'group' ? 'Tạo nhóm' : 'Tin nhắn mới'}</strong>
        <span />
      </div>
      {mode === 'group' && (
        <input
          className="input chat-search"
          placeholder="Tên nhóm"
          maxLength={80}
          value={groupName}
          onChange={(e) => setGroupName(e.target.value)}
        />
      )}
      <input
        className="input chat-search"
        placeholder="Tìm đồng nghiệp..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {c.error && <div className="chat-error">{c.error}</div>}
      <div className="chat-list">
        {filtered.map((p) => (
          <button
            key={p.userId}
            type="button"
            className="chat-item"
            onClick={() => {
              if (mode === 'new') {
                void c.startDirect(p.userId).then(onBack);
              } else {
                setPicked((prev) => {
                  const next = new Set(prev);
                  if (next.has(p.userId)) next.delete(p.userId);
                  else next.add(p.userId);
                  return next;
                });
              }
            }}
          >
            <Avatar name={p.name} url={p.avatarUrl} size={36} />
            <span className="chat-item-main">
              <strong>{p.name}</strong>
              <span className="chat-item-sub">{p.roleName}</span>
            </span>
            {mode === 'group' && <input type="checkbox" readOnly checked={picked.has(p.userId)} />}
            {mode === 'new' && p.online && <span className="chat-online" title="Đang trực tuyến" />}
          </button>
        ))}
        {filtered.length === 0 && <div className="chat-empty">Không có ai khác trong tổ chức.</div>}
      </div>
      {mode === 'group' && (
        <button type="button" className="btn-primary chat-create" onClick={() => void submitGroup()}>
          Tạo nhóm ({picked.size})
        </button>
      )}
    </>
  );
}
