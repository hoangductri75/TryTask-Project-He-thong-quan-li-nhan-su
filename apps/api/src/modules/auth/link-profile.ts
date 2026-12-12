import { prisma } from '../../lib/prisma.js';
import { templateNameForLegacyRole } from '../orgs/permissions.js';

type LinkableUser = {
  id: string;
  email: string;
  selfRegistered: boolean;
  emailVerifiedAt: Date | null;
};

// Gắn tài khoản tự đăng ký (đã xác minh email) vào hồ sơ nhân viên có CÙNG email, nếu hồ sơ đó chưa có tài khoản.
// Đồng thời thêm người đó vào tổ chức của hồ sơ với vai trò Nhân viên. Trả true nếu vừa liên kết được.
export async function tryLinkProfileByEmail(user: LinkableUser): Promise<boolean> {
  // Chỉ áp dụng cho tài khoản tự đăng ký, và chỉ khi người đó đã chứng minh sở hữu email
  if (!user.selfRegistered || !user.emailVerifiedAt) return false;

  const already = await prisma.employee.findUnique({
    where: { userId: user.id },
    select: { id: true },
  });
  if (already) return false;

  const candidate = await prisma.employee.findFirst({
    where: { email: user.email, userId: null, status: { not: 'RESIGNED' } },
    select: { id: true, orgId: true },
  });
  if (!candidate) return false;

  // Điều kiện userId: null bảo đảm hai tài khoản không cùng giành một hồ sơ
  const claimed = await prisma.employee.updateMany({
    where: { id: candidate.id, userId: null },
    data: { userId: user.id },
  });
  if (claimed.count !== 1) return false;

  if (candidate.orgId) {
    const role = await prisma.orgRole.findUnique({
      where: { orgId_name: { orgId: candidate.orgId, name: templateNameForLegacyRole('EMPLOYEE') } },
      select: { id: true },
    });
    if (role) {
      try {
        await prisma.membership.create({
          data: { orgId: candidate.orgId, userId: user.id, roleId: role.id },
        });
      } catch {
        // Đã là thành viên rồi
      }
    }
  }
  return true;
}