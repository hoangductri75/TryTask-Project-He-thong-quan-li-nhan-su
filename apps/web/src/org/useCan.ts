import { useCallback } from 'react';
import { useOrg } from './useOrg';

// Kiểm tra quyền của người dùng trong tổ chức đang chọn.
// Chủ sở hữu luôn có mọi quyền; không truyền quyền nào thì chỉ cần là thành viên.
export function useCan() {
  const { current } = useOrg();
  return useCallback(
    (...permissions: string[]) => {
      if (!current) return false;
      if (current.isOwner) return true;
      if (permissions.length === 0) return true;
      return permissions.some((p) => current.permissions.includes(p));
    },
    [current],
  );
}
