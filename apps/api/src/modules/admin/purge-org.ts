import { rm } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { prisma } from '../../lib/prisma.js';

// Xóa vĩnh viễn một tổ chức cùng toàn bộ dữ liệu của nó (dùng cho cả chủ ứng dụng lẫn chủ sở hữu tổ chức).
// Việc kiểm tra quyền và xác nhận tên phải làm trước khi gọi hàm này.
export async function purgeOrganization(orgId: string, warn: (msg: string) => void): Promise<void> {
  // Ghi nhớ các file đính kèm để dọn sau khi xóa dữ liệu
  const files = await prisma.supportMessage.findMany({
    where: { orgId, filePath: { not: null } },
    select: { filePath: true },
  });

  await prisma.$transaction(
    async (tx) => {
      await tx.taskComment.deleteMany({ where: { task: { orgId } } });
      await tx.task.deleteMany({ where: { orgId } });
      await tx.notification.deleteMany({ where: { orgId } });
      await tx.conversation.deleteMany({ where: { orgId } }); // thành viên và tin nhắn xóa theo

      await tx.payslipItem.deleteMany({ where: { payslip: { period: { orgId } } } });
      await tx.payslip.deleteMany({ where: { period: { orgId } } });
      await tx.payslip.deleteMany({ where: { employee: { orgId } } });
      await tx.payrollPeriod.deleteMany({ where: { orgId } });

      await tx.salaryItem.deleteMany({ where: { profile: { employee: { orgId } } } });
      await tx.salaryProfile.deleteMany({ where: { employee: { orgId } } });
      await tx.attendanceRecord.deleteMany({ where: { employee: { orgId } } });
      await tx.leaveRequest.deleteMany({ where: { employee: { orgId } } });

      await tx.employee.updateMany({ where: { orgId }, data: { managerId: null } });
      await tx.employee.deleteMany({ where: { orgId } });
      await tx.department.updateMany({ where: { orgId }, data: { parentId: null } });
      await tx.department.deleteMany({ where: { orgId } });
      await tx.position.deleteMany({ where: { orgId } });

      await tx.announcement.deleteMany({ where: { orgId } });
      await tx.membership.deleteMany({ where: { orgId } });
      await tx.orgRole.deleteMany({ where: { orgId } });
      await tx.paymentRequest.deleteMany({ where: { orgId } });
      await tx.supportMessage.deleteMany({ where: { orgId } });
      await tx.auditLog.deleteMany({ where: { orgId } });
      await tx.joinRequest.deleteMany({ where: { orgId } });
      await tx.organization.delete({ where: { id: orgId } });
    },
    { timeout: 60_000 },
  );

  // Dọn file đính kèm (lỗi ở đây không làm hỏng việc xóa)
  const uploadRoot = process.env.UPLOAD_DIR ?? 'uploads';
  for (const f of files) {
    if (!f.filePath) continue;
    try {
      await rm(f.filePath, { force: true });
      await rm(join(uploadRoot, 'support', basename(f.filePath)), { force: true });
    } catch {
      warn('Khong xoa duoc file dinh kem cua to chuc da xoa');
    }
  }
}
