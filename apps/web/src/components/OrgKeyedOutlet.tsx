import { Outlet } from 'react-router';
import { useOrg } from '../org/useOrg';

// Đổi tổ chức thì mọi trang bên trong được dựng lại và tải dữ liệu của tổ chức mới
export default function OrgKeyedOutlet() {
  const { current, loading } = useOrg();
  if (loading) return <div className="page-loading">Đang tải...</div>;
  return <Outlet key={current?.id ?? 'none'} />;
}