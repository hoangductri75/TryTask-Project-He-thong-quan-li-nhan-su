import { Outlet } from 'react-router';
import { useOrg } from '../org/useOrg';

type Props = {
  anyOf?: string[]; // cần ít nhất một trong các quyền này (chủ sở hữu luôn được)
  ownerOnly?: boolean; // chỉ chủ sở hữu
};

// Chặn trang theo quyền trong tổ chức đang chọn
export default function RequirePermission({ anyOf = [], ownerOnly = false }: Props) {
  const { current } = useOrg();
  const isOwner = current?.isOwner === true;
  const allowed = ownerOnly
    ? isOwner
    : isOwner || anyOf.length === 0 || anyOf.some((p) => current?.permissions.includes(p));

  if (!allowed) {
    return (
      <div className="empty-state">
        <h2>Bạn không có quyền truy cập trang này</h2>
        <p>Vui lòng liên hệ chủ sở hữu tổ chức nếu bạn cần quyền xem nội dung này.</p>
      </div>
    );
  }
  return <Outlet />;
}
