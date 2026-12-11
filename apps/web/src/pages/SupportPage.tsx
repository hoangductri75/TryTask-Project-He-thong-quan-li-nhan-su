import { useState } from 'react';
import ChatBox from '../components/ChatBox';
import { orgListMessages, orgSendMessage } from '../api/support';
import { useOrg } from '../org/useOrg';
import './AdminPage.css';

export default function SupportPage() {
  const { current } = useOrg();
  const orgId = current?.id ?? null;
  const [sent, setSent] = useState(0);

  if (!orgId) return <div className="page-loading">Đang tải...</div>;

  const requestUnlock = async () => {
    await orgSendMessage(orgId, `[Yêu cầu mở khóa / gia hạn] Tổ chức "${current?.name}" nhờ bên cung cấp xem xét.`);
    setSent((c) => c + 1);
  };

  return (
    <div>
      <h1>Hỗ trợ</h1>
      <p className="admin-sub">Trao đổi trực tiếp với bên cung cấp ứng dụng. Tin nhắn mới hiện sau vài giây.</p>
      <p>
        <button className="btn-outline" onClick={requestUnlock}>
          Gửi yêu cầu mở khóa / gia hạn
        </button>
      </p>
      <ChatBox
        key={sent}
        resetKey={orgId}
        load={() => orgListMessages(orgId)}
        send={(body, file) => orgSendMessage(orgId, body, file)}
        isMine={(m) => !m.fromPlatform}
      />
    </div>
  );
}