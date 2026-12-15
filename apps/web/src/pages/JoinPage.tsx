import { useNavigate, useSearchParams } from 'react-router';
import JoinPanel from '../components/JoinPanel';

// Trang mở từ mã QR / liên kết mời: /join?code=XXXXXXXXXX
export default function JoinPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  return (
    <div>
      <div className="page-header">
        <h1>Tham gia tổ chức</h1>
        <p>Gửi yêu cầu tham gia và chờ quản lý hoặc bộ phận nhân sự duyệt</p>
      </div>
      <JoinPanel initialCode={params.get('code') ?? ''} onJoined={() => navigate('/dashboard')} />
    </div>
  );
}
