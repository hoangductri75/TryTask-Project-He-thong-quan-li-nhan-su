import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { listAdminOrgs } from '../api/admin';
import type { AdminOrg } from '../api/admin';
import { adminListMessages, adminSendMessage } from '../api/support';
import ChatBox from '../components/ChatBox';
import './AdminPage.css';

export default function AdminSupportPage() {
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('org');
  const [orgs, setOrgs] = useState<AdminOrg[]>([]);
  const [query, setQuery] = useState('');

  // Danh sách công ty, tự làm mới mỗi 10 giây để cập nhật số tin mới
  useEffect(() => {
    let cancelled = false;
    const tick = () =>
      listAdminOrgs()
        .then((list) => {
          if (!cancelled) setOrgs(list);
        })
        .catch(() => {});
    tick();
    const timer = setInterval(tick, 10000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orgs
      .filter((o) => !q || o.name.toLowerCase().includes(q) || (o.ownerEmail ?? '').toLowerCase().includes(q))
      .sort((a, b) => b.unreadSupport - a.unreadSupport || a.name.localeCompare(b.name));
  }, [orgs, query]);

  const selected = orgs.find((o) => o.id === selectedId) ?? null;

  return (
    <div className="admin-main">
      <h1>Hỗ trợ</h1>
      <p className="admin-sub">Công ty có tin nhắn mới được xếp lên đầu.</p>

      <div className="support-layout">
        <div>
          <input
            className="admin-search"
            style={{ width: '100%', boxSizing: 'border-box' }}
            placeholder="Tìm công ty..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="support-list">
            {list.map((o) => (
              <button
                key={o.id}
                className={`support-item ${o.id === selectedId ? 'support-item--active' : ''}`}
                onClick={() => setParams({ org: o.id })}
              >
                <span>
                  <strong>{o.name}</strong>
                  <div className="admin-reason">{o.ownerEmail ?? ''}</div>
                </span>
                {o.unreadSupport > 0 && <span className="admin-nav-badge">{o.unreadSupport}</span>}
              </button>
            ))}
            {list.length === 0 && <div style={{ padding: 16 }}>Không có công ty nào.</div>}
          </div>
        </div>

        <div>
          {selected ? (
            <>
              <h2 style={{ marginTop: 0 }}>{selected.name}</h2>
              <ChatBox
                resetKey={selected.id}
                load={() => adminListMessages(selected.id)}
                send={(body, file) => adminSendMessage(selected.id, body, file)}
                isMine={(m) => m.fromPlatform}
              />
            </>
          ) : (
            <div className="admin-card" style={{ padding: 24 }}>
              Chọn một công ty ở bên trái để xem và trả lời tin nhắn.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}