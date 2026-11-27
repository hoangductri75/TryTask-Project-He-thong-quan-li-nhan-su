import { Link } from 'react-router';

export default function NotFoundPage() {
  return (
    <main className="home">
      <h1>Không tìm thấy trang</h1>
      <p>Địa chỉ bạn truy cập không tồn tại.</p>
      <Link to="/dashboard">Về trang chủ</Link>
    </main>
  );
}