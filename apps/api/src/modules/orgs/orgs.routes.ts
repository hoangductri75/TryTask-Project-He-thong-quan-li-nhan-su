import type { FastifyInstance } from 'fastify';
import '@fastify/jwt';
import { z } from 'zod';
import { recordAudit } from '../../lib/audit.js';
import { prisma } from '../../lib/prisma.js';
import { formatIssues } from '../../lib/validation.js';
import { authenticate } from '../../middlewares/auth.js';
import { buildAccess, covers, requireOrgAccess } from './access.js';
import type { OrgAccess } from './access.js';
import { PERMISSION_INFO, PERMISSION_KEYS } from './permissions.js';
import { purgeOrganization } from '../admin/purge-org.js';
import { createOrgWithTemplates, ensureDefaultMembership } from './provision.js';

const MAX_OWNED_ORGS = 5;
const MSG = {
  notFound: 'Khong tim thay',
  noRight: 'Ban khong co quyen thuc hien thao tac nay',
  escalate: 'Khong the cap quyen vuot qua quyen cua ban',
} as const;

const orgParams = z.object({ orgId: z.string().uuid() });
const roleParams = z.object({ orgId: z.string().uuid(), roleId: z.string().uuid() });
const memberParams = z.object({ orgId: z.string().uuid(), userId: z.string().uuid() });

const createOrgSchema = z.object({
  name: z.string().trim().min(2).max(100),
  ownerName: z.string().trim().min(1).max(100).optional(),
});
const renameSchema = z.object({ name: z.string().trim().min(2).max(100) });
const roleBodySchema = z.object({
  name: z.string().trim().min(2).max(50),
  description: z.string().trim().max(200).optional(),
  permissions: z.array(z.enum(PERMISSION_KEYS)).max(PERMISSION_KEYS.length),
});
const memberRoleSchema = z.object({ roleId: z.string().uuid() });

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 'P2002'
  );
}

function accessPayload(access: OrgAccess) {
  return {
    roleName: access.roleName,
    isOwner: access.isOwner,
    permissions: [...access.permissions],
  };
}

export async function organizationRoutes(app: FastifyInstance) {
  const auth = { preHandler: authenticate };

  // ===== Danh mục quyền (để giao diện hiển thị các ô tích chọn) =====
  app.get('/permissions', auth, async () => {
    return {
      permissions: PERMISSION_KEYS.map((key) => ({ key, ...PERMISSION_INFO[key] })),
    };
  });

  // ===== Các tổ chức của tôi, kèm quyền của tôi ở mỗi tổ chức =====
  app.get('/orgs/mine', auth, async (request) => {
    const userId = request.user.sub;
    await ensureDefaultMembership(userId);

    const rows = await prisma.membership.findMany({
      where: { userId },
      orderBy: { joinedAt: 'asc' },
      select: {
        org: { select: { id: true, name: true, isDefault: true } },
        role: { select: { id: true, name: true, isOwner: true, permissions: true } },
      },
    });

    return {
      orgs: rows.map((m) => ({
        id: m.org.id,
        name: m.org.name,
        isDefault: m.org.isDefault,
        ...accessPayload(buildAccess(m.org.id, m.role)),
      })),
    };
  });

  // ===== Tạo tổ chức mới (người tạo là Chủ sở hữu) =====
  app.post(
    '/orgs',
    { preHandler: authenticate, config: { rateLimit: { max: 10, timeWindow: '1 hour' } } },
    async (request, reply) => {
      const parsed = createOrgSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send(formatIssues(parsed.error));
      }

      const owned = await prisma.membership.count({
        where: { userId: request.user.sub, role: { isOwner: true } },
      });
      if (owned >= MAX_OWNED_ORGS) {
        return reply.code(409).send({ message: 'Ban da dat gioi han so to chuc co the tao' });
      }

      const org = await createOrgWithTemplates({
        name: parsed.data.name,
        ownerUserId: request.user.sub,
        ownerName: parsed.data.ownerName,
      });

      await recordAudit(request, {
        action: 'ORG_CREATED',
        entityType: 'Organization',
        entityId: org.id,
        summary: `Tạo tổ chức "${org.name}"`,
      });

      return reply.code(201).send({ org });
    },
  );

  // ===== Thông tin một tổ chức và quyền của tôi trong đó =====
  app.get('/orgs/:orgId', auth, async (request, reply) => {
    const params = orgParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }
    const access = await requireOrgAccess(request, reply, params.data.orgId);
    if (!access) return reply;

    const org = await prisma.organization.findUnique({
      where: { id: access.orgId },
      select: { id: true, name: true, isDefault: true, _count: { select: { memberships: true } } },
    });
    if (!org) {
      return reply.code(404).send({ message: MSG.notFound });
    }

    return {
      org: {
        id: org.id,
        name: org.name,
        isDefault: org.isDefault,
        memberCount: org._count.memberships,
        ...accessPayload(access),
      },
    };
  });

  // ===== Đổi tên tổ chức =====
  app.patch('/orgs/:orgId', auth, async (request, reply) => {
    const params = orgParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }
    const parsed = renameSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send(formatIssues(parsed.error));
    }
    const access = await requireOrgAccess(request, reply, params.data.orgId, 'org.manage');
    if (!access) return reply;

    await prisma.organization.update({
      where: { id: access.orgId },
      data: { name: parsed.data.name },
    });

    await recordAudit(request, {
      action: 'ORG_RENAMED',
      entityType: 'Organization',
      entityId: access.orgId,
      summary: `Đổi tên tổ chức thành "${parsed.data.name}"`,
    });

    return reply.code(204).send();
  });

  // ===== Danh sách vai trò =====
  app.get('/orgs/:orgId/roles', auth, async (request, reply) => {
    const params = orgParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }
    const access = await requireOrgAccess(
      request,
      reply,
      params.data.orgId,
      'roles.manage',
      'members.manage',
    );
    if (!access) return reply;

    const rows = await prisma.orgRole.findMany({
      where: { orgId: access.orgId },
      select: {
        id: true,
        name: true,
        description: true,
        permissions: true,
        isOwner: true,
        _count: { select: { memberships: true } },
      },
    });

    const roles = rows
      .map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        isOwner: r.isOwner,
        permissions: r.isOwner ? [...PERMISSION_KEYS] : r.permissions,
        memberCount: r._count.memberships,
      }))
      .sort((a, b) => Number(b.isOwner) - Number(a.isOwner) || a.name.localeCompare(b.name));

    return { roles };
  });

  // ===== Tạo vai trò mới =====
  app.post('/orgs/:orgId/roles', auth, async (request, reply) => {
    const params = orgParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }
    const parsed = roleBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send(formatIssues(parsed.error));
    }
    const access = await requireOrgAccess(request, reply, params.data.orgId, 'roles.manage');
    if (!access) return reply;

    const permissions = [...new Set(parsed.data.permissions)];
    // Chống leo thang: không tạo vai trò có quyền mà chính mình không có
    if (!covers(access, permissions)) {
      return reply.code(403).send({ message: MSG.escalate });
    }

    try {
      const role = await prisma.orgRole.create({
        data: {
          orgId: access.orgId,
          name: parsed.data.name,
          description: parsed.data.description ?? null,
          permissions,
        },
        select: { id: true, name: true },
      });

      await recordAudit(request, {
        action: 'ORG_ROLE_CREATED',
        entityType: 'OrgRole',
        entityId: role.id,
        summary: `Tạo vai trò "${role.name}"`,
      });

      return reply.code(201).send({ role });
    } catch (err) {
      if (isUniqueViolation(err)) {
        return reply.code(409).send({ message: 'Ten vai tro da ton tai' });
      }
      throw err;
    }
  });

  // ===== Sửa vai trò =====
  app.patch('/orgs/:orgId/roles/:roleId', auth, async (request, reply) => {
    const params = roleParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }
    const parsed = roleBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send(formatIssues(parsed.error));
    }
    const access = await requireOrgAccess(request, reply, params.data.orgId, 'roles.manage');
    if (!access) return reply;

    const role = await prisma.orgRole.findFirst({
      where: { id: params.data.roleId, orgId: access.orgId },
      select: { id: true, isOwner: true, permissions: true },
    });
    if (!role) {
      return reply.code(404).send({ message: MSG.notFound });
    }
    if (role.isOwner) {
      return reply.code(409).send({ message: 'Khong the sua vai tro chu so huu' });
    }

    const permissions = [...new Set(parsed.data.permissions)];
    // Không sửa vai trò vượt quá quyền của mình, và không nâng nó vượt quá quyền của mình
    if (!covers(access, role.permissions) || !covers(access, permissions)) {
      return reply.code(403).send({ message: MSG.escalate });
    }

    try {
      await prisma.orgRole.update({
        where: { id: role.id },
        data: {
          name: parsed.data.name,
          description: parsed.data.description ?? null,
          permissions,
        },
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        return reply.code(409).send({ message: 'Ten vai tro da ton tai' });
      }
      throw err;
    }

    await recordAudit(request, {
      action: 'ORG_ROLE_UPDATED',
      entityType: 'OrgRole',
      entityId: role.id,
      summary: `Sửa vai trò "${parsed.data.name}"`,
    });

    return reply.code(204).send();
  });

  // ===== Xóa vai trò (chỉ khi không có ai đang dùng) =====
  app.delete('/orgs/:orgId/roles/:roleId', auth, async (request, reply) => {
    const params = roleParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }
    const access = await requireOrgAccess(request, reply, params.data.orgId, 'roles.manage');
    if (!access) return reply;

    const role = await prisma.orgRole.findFirst({
      where: { id: params.data.roleId, orgId: access.orgId },
      select: { id: true, name: true, isOwner: true, permissions: true, _count: { select: { memberships: true } } },
    });
    if (!role) {
      return reply.code(404).send({ message: MSG.notFound });
    }
    if (role.isOwner) {
      return reply.code(409).send({ message: 'Khong the xoa vai tro chu so huu' });
    }
    if (role._count.memberships > 0) {
      return reply.code(409).send({ message: 'Vai tro dang co nguoi su dung, hay doi vai tro cho ho truoc' });
    }
    if (!covers(access, role.permissions)) {
      return reply.code(403).send({ message: MSG.escalate });
    }

    await prisma.orgRole.delete({ where: { id: role.id } });

    await recordAudit(request, {
      action: 'ORG_ROLE_DELETED',
      entityType: 'OrgRole',
      entityId: role.id,
      summary: `Xóa vai trò "${role.name}"`,
    });

    return reply.code(204).send();
  });

  // ===== Danh sách thành viên (mọi thành viên đều xem được) =====
  app.get('/orgs/:orgId/members', auth, async (request, reply) => {
    const params = orgParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }
    const access = await requireOrgAccess(request, reply, params.data.orgId);
    if (!access) return reply;

    const rows = await prisma.membership.findMany({
      where: { orgId: access.orgId },
      take: 500,
      select: {
        displayName: true,
        workEmail: true,
        workPhone: true,
        joinedAt: true,
        role: { select: { id: true, name: true, isOwner: true } },
        user: { select: { id: true, email: true, employees: { select: { fullName: true }, take: 1 } } },
      },
    });

    const members = rows
      .map((m) => ({
        userId: m.user.id,
        email: m.user.email,
        name: m.displayName ?? m.user.employees[0]?.fullName ?? null,
        workEmail: m.workEmail,
        workPhone: m.workPhone,
        roleId: m.role.id,
        roleName: m.role.name,
        isOwner: m.role.isOwner,
        joinedAt: m.joinedAt.toISOString(),
      }))
      .sort((a, b) => Number(b.isOwner) - Number(a.isOwner) || a.email.localeCompare(b.email));

    return { members };
  });

  // ===== Đổi vai trò của một thành viên =====
  app.patch('/orgs/:orgId/members/:userId', auth, async (request, reply) => {
    const params = memberParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }
    const parsed = memberRoleSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send(formatIssues(parsed.error));
    }
    const { orgId, userId } = params.data;

    const access = await requireOrgAccess(request, reply, orgId, 'members.manage');
    if (!access) return reply;

    // Không tự đổi vai trò của mình (tránh tự nâng quyền hoặc tự khóa mình)
    if (userId === request.user.sub) {
      return reply.code(400).send({ message: 'Khong the doi vai tro cua chinh minh' });
    }

    const target = await prisma.membership.findUnique({
      where: { orgId_userId: { orgId, userId } },
      select: { role: { select: { isOwner: true, permissions: true } }, user: { select: { email: true } } },
    });
    if (!target) {
      return reply.code(404).send({ message: MSG.notFound });
    }
    if (target.role.isOwner) {
      return reply.code(403).send({ message: 'Khong the doi vai tro cua chu so huu' });
    }

    const newRole = await prisma.orgRole.findFirst({
      where: { id: parsed.data.roleId, orgId },
      select: { id: true, name: true, isOwner: true, permissions: true },
    });
    if (!newRole) {
      return reply.code(404).send({ message: 'Khong tim thay vai tro' });
    }
    if (newRole.isOwner) {
      return reply.code(409).send({ message: 'Khong the cap vai tro chu so huu' });
    }

    // Chống leo thang: không đổi vai trò người ở trên mình, và không cấp vai trò vượt quá quyền của mình
    if (!covers(access, target.role.permissions) || !covers(access, newRole.permissions)) {
      return reply.code(403).send({ message: MSG.escalate });
    }

    await prisma.membership.update({
      where: { orgId_userId: { orgId, userId } },
      data: { roleId: newRole.id },
    });

    await recordAudit(request, {
      action: 'ORG_MEMBER_ROLE_CHANGED',
      entityType: 'Organization',
      entityId: orgId,
      summary: `Đổi vai trò của ${target.user.email} thành "${newRole.name}"`,
    });

    return reply.code(204).send();
  });

  // ===== Xóa thành viên, hoặc tự rời tổ chức =====
  app.delete('/orgs/:orgId/members/:userId', auth, async (request, reply) => {
    const params = memberParams.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({ message: 'ID khong hop le' });
    }
    const { orgId, userId } = params.data;
    const isSelf = userId === request.user.sub;

    // Tự rời: chỉ cần là thành viên. Xóa người khác: cần quyền quản lý thành viên.
    const access = isSelf
      ? await requireOrgAccess(request, reply, orgId)
      : await requireOrgAccess(request, reply, orgId, 'members.manage');
    if (!access) return reply;

    const target = await prisma.membership.findUnique({
      where: { orgId_userId: { orgId, userId } },
      select: { role: { select: { isOwner: true, permissions: true } }, user: { select: { email: true } } },
    });
    if (!target) {
      return reply.code(404).send({ message: MSG.notFound });
    }
    if (target.role.isOwner) {
      // Chủ sở hữu chỉ tự rời được khi tổ chức còn một chủ sở hữu khác; nếu không phải chuyển quyền trước
      const otherOwners = isSelf
        ? await prisma.membership.count({ where: { orgId, userId: { not: userId }, role: { isOwner: true } } })
        : 0;
      if (!isSelf || otherOwners === 0) {
        return reply.code(409).send({
          message: isSelf
            ? 'Bạn là chủ sở hữu duy nhất. Hãy chuyển quyền chủ sở hữu cho người khác trước khi rời.'
            : 'Không thể xóa chủ sở hữu khỏi tổ chức',
        });
      }
    }
    if (!isSelf && !covers(access, target.role.permissions)) {
      return reply.code(403).send({ message: MSG.noRight });
    }

    // Gỡ liên kết hồ sơ nhân viên với tài khoản (hồ sơ vẫn giữ lại cho bộ phận nhân sự xử lý);
    // nếu không, hệ thống sẽ tự đưa người dùng quay lại tổ chức mặc định ở lần tải sau
    await prisma.$transaction([
      prisma.membership.delete({ where: { orgId_userId: { orgId, userId } } }),
      prisma.employee.updateMany({ where: { orgId, userId }, data: { userId: null } }),
    ]);

    await recordAudit(request, {
      action: isSelf ? 'ORG_MEMBER_LEFT' : 'ORG_MEMBER_REMOVED',
      entityType: 'Organization',
      entityId: orgId,
      summary: isSelf ? 'Rời tổ chức' : `Xóa ${target.user.email} khỏi tổ chức`,
    });

    return reply.code(204).send();
  });

  // ===== Chủ sở hữu chuyển quyền cho người khác rồi rời tổ chức (một thao tác duy nhất) =====
  app.post('/orgs/:orgId/leave-as-owner', auth, async (request, reply) => {
    const params = orgParams.safeParse(request.params);
    const body = z.object({ successorUserId: z.string().uuid() }).safeParse(request.body);
    if (!params.success || !body.success) {
      return reply.code(400).send({ message: 'Dữ liệu không hợp lệ' });
    }
    const { orgId } = params.data;
    const me = request.user.sub;

    const access = await requireOrgAccess(request, reply, orgId);
    if (!access) return reply;
    if (!access.isOwner) return reply.code(403).send({ message: MSG.noRight });
    if (body.data.successorUserId === me) {
      return reply.code(400).send({ message: 'Hãy chọn một người khác làm chủ sở hữu mới.' });
    }

    const successor = await prisma.membership.findUnique({
      where: { orgId_userId: { orgId, userId: body.data.successorUserId } },
      select: { user: { select: { email: true } } },
    });
    if (!successor) return reply.code(404).send({ message: 'Người được chọn không thuộc tổ chức.' });

    const ownerRole = await prisma.orgRole.findFirst({ where: { orgId, isOwner: true }, select: { id: true } });
    if (!ownerRole) return reply.code(500).send({ message: 'Tổ chức thiếu vai trò chủ sở hữu.' });

    await prisma.$transaction([
      prisma.membership.update({
        where: { orgId_userId: { orgId, userId: body.data.successorUserId } },
        data: { roleId: ownerRole.id },
      }),
      prisma.membership.delete({ where: { orgId_userId: { orgId, userId: me } } }),
      prisma.employee.updateMany({ where: { orgId, userId: me }, data: { userId: null } }),
    ]);

    await recordAudit(request, {
      action: 'ORG_OWNER_TRANSFERRED',
      entityType: 'Organization',
      entityId: orgId,
      summary: `Chuyển quyền chủ sở hữu cho ${successor.user.email} và rời tổ chức`,
    });
    return reply.code(204).send();
  });

  // ===== Chủ sở hữu xóa vĩnh viễn tổ chức của mình (phải gõ lại đúng tên tổ chức) =====
  app.delete(
    '/orgs/:orgId',
    { preHandler: authenticate, config: { rateLimit: { max: 5, timeWindow: '1 hour' } } },
    async (request, reply) => {
      const params = orgParams.safeParse(request.params);
      const body = z.object({ confirmName: z.string().trim().min(1).max(100) }).safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.code(400).send({ message: 'Dữ liệu không hợp lệ' });
      }
      const { orgId } = params.data;

      const access = await requireOrgAccess(request, reply, orgId);
      if (!access) return reply;
      if (!access.isOwner) return reply.code(403).send({ message: MSG.noRight });

      const org = await prisma.organization.findUnique({
        where: { id: orgId },
        select: { name: true, isDefault: true },
      });
      if (!org) return reply.code(404).send({ message: MSG.notFound });
      if (org.isDefault) {
        return reply.code(409).send({ message: 'Không thể xóa tổ chức mặc định của hệ thống.' });
      }
      if (body.data.confirmName !== org.name) {
        return reply.code(400).send({ message: 'Tên xác nhận không đúng.' });
      }

      await purgeOrganization(orgId, (m) => request.log.warn(m));
      await recordAudit(request, {
        action: 'ORG_DELETED',
        orgId: null,
        entityType: 'Organization',
        entityId: orgId,
        summary: `Chủ sở hữu xóa tổ chức "${org.name}"`,
      });
      return reply.code(204).send();
    },
  );
}