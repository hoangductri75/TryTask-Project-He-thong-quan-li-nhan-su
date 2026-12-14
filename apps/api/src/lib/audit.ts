import type { FastifyRequest } from 'fastify';
import { prisma } from './prisma.js';
import { orgOf } from '../modules/orgs/access.js';

type AuditEntry = {
  action: string; // mã hành động, ví dụ EMPLOYEE_CREATED
  actorUserId?: string | null;
  actorEmail?: string | null;
  entityType?: string;
  entityId?: string;
  summary?: string; // mô tả ngắn cho người đọc, KHÔNG được chứa mật khẩu hay token
  orgId?: string | null; // tổ chức liên quan; không truyền thì lấy theo tổ chức của yêu cầu, null = nhật ký cấp hệ thống
};

// Ghi một dòng nhật ký. Lỗi khi ghi chỉ được báo vào log hệ thống, không làm hỏng thao tác chính.
export async function recordAudit(request: FastifyRequest, entry: AuditEntry): Promise<void> {
  try {
    // Người thực hiện: ưu tiên giá trị truyền vào, nếu không thì lấy từ token đã xác thực
    const actorUserId = entry.actorUserId ?? request.user?.sub ?? null;

    let orgId: string | null = null;
    if (entry.orgId !== undefined) {
      orgId = entry.orgId; // truyền tường minh (kể cả null cho nhật ký cấp hệ thống)
    } else {
      try {
        orgId = orgOf(request)?.orgId ?? null;
      } catch {
        orgId = null; // route không gắn với tổ chức nào
      }
    }

    let actorEmail = entry.actorEmail ?? null;
    if (!actorEmail && actorUserId) {
      const user = await prisma.user.findUnique({
        where: { id: actorUserId },
        select: { email: true },
      });
      actorEmail = user?.email ?? null;
    }

    await prisma.auditLog.create({
      data: {
        action: entry.action,
        actorUserId,
        actorEmail: actorEmail ? actorEmail.slice(0, 254) : null,
        entityType: entry.entityType ?? null,
        entityId: entry.entityId ?? null,
        summary: entry.summary ? entry.summary.slice(0, 500) : null,
        ip: request.ip,
        orgId,
      },
    });
  } catch (err) {
    request.log.error({ err }, 'Khong ghi duoc nhat ky thao tac');
  }
}