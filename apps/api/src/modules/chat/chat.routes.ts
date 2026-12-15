import '@fastify/multipart';
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import '@fastify/jwt';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';
import { formatIssues } from '../../lib/validation.js';
import { authenticate } from '../../middlewares/auth.js';
import { UPLOAD_ROOT, sniffMime } from '../billing/support-files.js';
import { orgOf, requireOrg } from '../orgs/access.js';
import { STORAGE_FULL_MESSAGE, hasRoomFor } from '../../lib/storage-quota.js';
import { addStream, isOnline, pushTo, removeStream } from './hub.js';

const CHAT_DIR = path.join(UPLOAD_ROOT, 'chat');
const idParams = z.object({ id: z.string().uuid() });
const MAX_MEMBERS = 200;

const MEDIA_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'audio/webm': 'webm',
  'audio/mp4': 'm4a',
  'audio/ogg': 'ogg',
};

// Tài liệu: nhận dạng theo nội dung (PDF, Office mới dạng zip, Office cũ dạng OLE) và đuôi tệp phù hợp
const DOC_TYPES: Record<string, { mime: string }> = {
  pdf: { mime: 'application/pdf' },
  doc: { mime: 'application/msword' },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  xls: { mime: 'application/vnd.ms-excel' },
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  ppt: { mime: 'application/vnd.ms-powerpoint' },
  pptx: { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
};

function sniffDocument(b: Buffer, originalName: string): { mime: string; ext: string } | null {
  const ext = originalName.split('.').pop()?.toLowerCase() ?? '';
  const type = DOC_TYPES[ext];
  if (!type || b.length < 8) return null;
  const isPdf = b.subarray(0, 4).toString('ascii') === '%PDF';
  const isZip = b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;
  const isOle = b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0;
  const ok = ext === 'pdf' ? isPdf : ['docx', 'xlsx', 'pptx'].includes(ext) ? isZip : isOle;
  return ok ? { mime: type.mime, ext } : null;
}

const messageSelect = {
  id: true,
  conversationId: true,
  senderId: true,
  body: true,
  fileName: true,
  fileType: true,
  fileSize: true,
  createdAt: true,
  replyToId: true,
  editedAt: true,
  deletedAt: true,
  pinnedAt: true,
} as const;

type MessageRow = {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  fileName: string | null;
  fileType: string | null;
  fileSize: number | null;
  createdAt: Date;
  replyToId: string | null;
  editedAt: Date | null;
  deletedAt: Date | null;
  pinnedAt: Date | null;
};

const EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏'] as const;

type ReplyInfo = { id: string; senderName: string; body: string; fileName: string | null; deleted: boolean };
type ReactionInfo = { emoji: string; count: number; mine: boolean };

function toMessage(m: MessageRow) {
  const deleted = m.deletedAt !== null;
  return {
    id: m.id,
    conversationId: m.conversationId,
    senderId: m.senderId,
    body: deleted ? '' : m.body,
    createdAt: m.createdAt.toISOString(),
    file: !deleted && m.fileType ? { name: m.fileName ?? 'tep', type: m.fileType, size: m.fileSize ?? 0 } : null,
    edited: m.editedAt !== null && !deleted,
    deleted,
    pinned: m.pinnedAt !== null && !deleted,
    replyTo: null as ReplyInfo | null,
    reactions: [] as ReactionInfo[],
  };
}

// Tên hiển thị và ảnh đại diện của các tài khoản trong một tổ chức
async function profiles(orgId: string, userIds: string[]) {
  const [employees, users] = await Promise.all([
    prisma.employee.findMany({
      where: { orgId, userId: { in: userIds } },
      select: { userId: true, fullName: true },
    }),
    prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, email: true, avatarPath: true },
    }),
  ]);
  const names = new Map(employees.map((e) => [e.userId, e.fullName]));
  return new Map(
    users.map((u) => [
      u.id,
      {
        userId: u.id,
        name: names.get(u.id) ?? u.email.split('@')[0],
        avatarUrl: u.avatarPath ? `/public/profile/${u.avatarPath}` : null,
        online: isOnline(u.id),
      },
    ]),
  );
}

// Bổ sung tên người gửi, tin được trả lời và reaction (tính theo người xem) cho danh sách tin nhắn
async function enrich(orgId: string, me: string, rows: MessageRow[]) {
  const ids = rows.map((r) => r.id);
  const replyIds = [...new Set(rows.map((r) => r.replyToId).filter((x): x is string => !!x))];
  const [reacts, replies] = await Promise.all([
    ids.length > 0
      ? prisma.messageReaction.findMany({
          where: { messageId: { in: ids } },
          select: { messageId: true, userId: true, emoji: true },
        })
      : Promise.resolve([]),
    replyIds.length > 0
      ? prisma.chatMessage.findMany({
          where: { id: { in: replyIds } },
          select: { id: true, senderId: true, body: true, fileName: true, fileType: true, deletedAt: true },
        })
      : Promise.resolve([]),
  ]);
  const prof = await profiles(orgId, [...new Set([...rows.map((r) => r.senderId), ...replies.map((r) => r.senderId)])]);

  const byMessage = new Map<string, Map<string, ReactionInfo>>();
  for (const r of reacts) {
    const per = byMessage.get(r.messageId) ?? new Map<string, ReactionInfo>();
    const cur = per.get(r.emoji) ?? { emoji: r.emoji, count: 0, mine: false };
    cur.count += 1;
    if (r.userId === me) cur.mine = true;
    per.set(r.emoji, cur);
    byMessage.set(r.messageId, per);
  }
  const replyMap = new Map(
    replies.map((r) => [
      r.id,
      {
        id: r.id,
        senderName: prof.get(r.senderId)?.name ?? 'Người dùng',
        body: r.deletedAt ? '' : r.body.slice(0, 120),
        fileName: r.deletedAt ? null : r.fileType ? (r.fileName ?? 'tệp') : null,
        deleted: r.deletedAt !== null,
      } satisfies ReplyInfo,
    ]),
  );

  return rows.map((r) => ({
    ...toMessage(r),
    senderName: prof.get(r.senderId)?.name ?? 'Người dùng',
    replyTo: r.replyToId ? (replyMap.get(r.replyToId) ?? null) : null,
    reactions: r.deletedAt ? [] : [...(byMessage.get(r.id)?.values() ?? [])],
  }));
}

// Được tạo nhóm: chủ sở hữu, người có quyền quản lý nhóm/duyệt, hoặc người có cấp dưới (trưởng phòng)
async function canCreateGroup(request: FastifyRequest): Promise<boolean> {
  const a = orgOf(request);
  if (a.isOwner) return true;
  const managerial = [
    'leave.approve_team',
    'leave.approve_all',
    'tasks.view_team',
    'tasks.view_all',
    'attendance.view_team',
    'attendance.view_all',
    'employees.manage',
  ] as const;
  if (managerial.some((p) => a.permissions.has(p))) return true;
  const me = await prisma.employee.findFirst({
    where: { userId: request.user.sub, orgId: a.orgId },
    select: { id: true },
  });
  if (!me) return false;
  return (await prisma.employee.count({ where: { orgId: a.orgId, managerId: me.id, status: { not: 'RESIGNED' } } })) > 0;
}

async function membersOf(conversationId: string): Promise<string[]> {
  const rows = await prisma.conversationMember.findMany({ where: { conversationId }, select: { userId: true } });
  return rows.map((r) => r.userId);
}

// Cuộc trò chuyện mà người gọi là thành viên và thuộc đúng tổ chức hiện tại
async function myConversation(request: FastifyRequest, id: string) {
  return prisma.conversation.findFirst({
    where: { id, orgId: orgOf(request).orgId, members: { some: { userId: request.user.sub } } },
    select: { id: true, type: true, name: true, createdById: true },
  });
}

export async function storeFile(buffer: Buffer, originalName: string, dir: string = CHAT_DIR) {
  let media = sniffMime(buffer);
  // Tin nhắn thoại: ứng dụng đặt tên tệp "voice-..." ; thùng chứa webm/mp4/ogg được coi là âm thanh
  if (/^voice-/.test(originalName)) {
    if (media === 'video/webm') media = 'audio/webm';
    else if (media === 'video/mp4') media = 'audio/mp4';
    else if (buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === 'OggS') media = 'audio/ogg';
  }
  let mime: string | null = null;
  let ext: string | null = null;
  if (media) {
    mime = media;
    ext = MEDIA_EXT[media] ?? null;
  } else {
    const doc = sniffDocument(buffer, originalName);
    if (doc) {
      mime = doc.mime;
      ext = doc.ext;
    }
  }
  if (!mime || !ext) return null;
  const stored = `${randomUUID()}.${ext}`;
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, stored), buffer);
  const cleanName = originalName.replace(/[^\p{L}\p{N} ._-]/gu, '_').slice(0, 120) || `tep.${ext}`;
  return { mime, stored, size: buffer.length, name: cleanName };
}

async function conversationDto(request: FastifyRequest, convId: string) {
  const orgId = orgOf(request).orgId;
  const conv = await prisma.conversation.findFirstOrThrow({
    where: { id: convId, orgId },
    select: {
      id: true,
      type: true,
      name: true,
      createdById: true,
      lastMessageAt: true,
      members: { select: { userId: true, lastReadAt: true } },
      messages: { orderBy: { createdAt: 'desc' }, take: 1, select: messageSelect },
    },
  });
  const me = request.user.sub;
  const mine = conv.members.find((m) => m.userId === me);
  const unread = mine
    ? await prisma.chatMessage.count({
        where: { conversationId: conv.id, createdAt: { gt: mine.lastReadAt }, senderId: { not: me } },
      })
    : 0;
  const prof = await profiles(orgId, conv.members.map((m) => m.userId));
  const others = conv.members.filter((m) => m.userId !== me).map((m) => prof.get(m.userId)).filter((p) => !!p);
  return {
    id: conv.id,
    type: conv.type,
    name: conv.type === 'GROUP' ? (conv.name ?? 'Nhóm') : (others[0]?.name ?? 'Người dùng'),
    avatarUrl: conv.type === 'DIRECT' ? (others[0]?.avatarUrl ?? null) : null,
    peerUserId: conv.type === 'DIRECT' ? (others[0]?.userId ?? null) : null,
    online: conv.type === 'DIRECT' ? (others[0]?.online ?? false) : false,
    createdById: conv.createdById,
    memberCount: conv.members.length,
    members: others.map((p) => ({ userId: p.userId, name: p.name, avatarUrl: p.avatarUrl })),
    lastMessageAt: conv.lastMessageAt.toISOString(),
    lastMessage: conv.messages[0] ? toMessage(conv.messages[0]) : null,
    unread,
  };
}

async function deliver(request: FastifyRequest, conversationId: string, row: MessageRow) {
  const orgId = orgOf(request).orgId;
  const members = await membersOf(conversationId);
  await prisma.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: row.createdAt } });
  const [dto] = await enrich(orgId, request.user.sub, [row]);
  pushTo(members, 'message', { orgId, message: { ...dto, reactions: [] } });
  return dto;
}

// Báo cho mọi thành viên: tin nhắn này đã thay đổi (sửa, thu hồi, reaction, ghim) để họ tải lại tin đó
async function notifyUpdate(request: FastifyRequest, conversationId: string, messageId: string) {
  pushTo(await membersOf(conversationId), 'message_update', {
    orgId: orgOf(request).orgId,
    conversationId,
    messageId,
  });
}

export async function chatRoutes(app: FastifyInstance) {
  const auth = { preHandler: [authenticate, requireOrg()] };

  app.addHook('onRequest', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store');
  });

  // ===== Luồng sự kiện thời gian thực (tin nhắn mới, cuộc gọi) =====
  app.get('/chat/stream', { preHandler: [authenticate] }, async (request, reply) => {
    const userId = request.user.sub;
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      // Phản hồi đi thẳng qua res.raw nên phải tự khai báo CORS
      'Access-Control-Allow-Origin': new URL(env.APP_URL).origin,
      'Access-Control-Allow-Credentials': 'true',
    });
    res.write('retry: 3000\n\n');
    addStream(userId, res);
    const beat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        // đã đóng
      }
    }, 25_000);
    request.raw.on('close', () => {
      clearInterval(beat);
      removeStream(userId, res);
    });
  });

  // ===== Danh bạ: thành viên khác trong tổ chức =====
  app.get('/chat/people', auth, async (request) => {
    const orgId = orgOf(request).orgId;
    const { search } = z.object({ search: z.string().trim().max(100).optional() }).parse(request.query);
    const members = await prisma.membership.findMany({
      where: { orgId, userId: { not: request.user.sub } },
      take: 500,
      select: { userId: true, role: { select: { name: true } } },
    });
    const prof = await profiles(orgId, members.map((m) => m.userId));
    let people = members.map((m) => ({ ...prof.get(m.userId)!, roleName: m.role.name }));
    if (search) {
      const q = search.toLowerCase();
      people = people.filter((p) => p.name.toLowerCase().includes(q));
    }
    people.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    return { people, canCreateGroup: await canCreateGroup(request) };
  });

  // ===== Danh sách cuộc trò chuyện =====
  app.get('/chat/conversations', auth, async (request) => {
    const orgId = orgOf(request).orgId;
    const rows = await prisma.conversation.findMany({
      where: { orgId, members: { some: { userId: request.user.sub } } },
      orderBy: { lastMessageAt: 'desc' },
      take: 100,
      select: { id: true },
    });
    const conversations = [];
    for (const r of rows) conversations.push(await conversationDto(request, r.id));
    return { conversations, canCreateGroup: await canCreateGroup(request) };
  });

  // ===== Mở cuộc trò chuyện riêng, hoặc tạo nhóm (chỉ cấp quản lý) =====
  const createSchema = z.discriminatedUnion('type', [
    z.object({ type: z.literal('DIRECT'), userId: z.string().uuid() }),
    z.object({
      type: z.literal('GROUP'),
      name: z.string().trim().min(1).max(80),
      userIds: z.array(z.string().uuid()).min(1).max(MAX_MEMBERS),
    }),
  ]);

  app.post('/chat/conversations', auth, async (request, reply) => {
    const parsed = createSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send(formatIssues(parsed.error));
    const orgId = orgOf(request).orgId;
    const me = request.user.sub;
    const input = parsed.data;

    const targetIds = input.type === 'DIRECT' ? [input.userId] : [...new Set(input.userIds)].filter((id) => id !== me);
    if (targetIds.length === 0 || targetIds.includes(me)) {
      return reply.code(400).send({ message: 'Nguoi nhan khong hop le' });
    }
    // Mọi người tham gia phải là thành viên của tổ chức này
    const valid = await prisma.membership.count({ where: { orgId, userId: { in: targetIds } } });
    if (valid !== targetIds.length) return reply.code(400).send({ message: 'Co nguoi khong thuoc to chuc nay' });

    if (input.type === 'DIRECT') {
      const key = [me, input.userId].sort().join(':');
      const existing = await prisma.conversation.findUnique({
        where: { orgId_directKey: { orgId, directKey: key } },
        select: { id: true },
      });
      if (existing) return { conversation: await conversationDto(request, existing.id) };
      try {
        const created = await prisma.conversation.create({
          data: {
            orgId,
            type: 'DIRECT',
            directKey: key,
            createdById: me,
            members: { create: [{ userId: me }, { userId: input.userId }] },
          },
          select: { id: true },
        });
        pushTo([input.userId], 'conversation', { orgId, id: created.id });
        return reply.code(201).send({ conversation: await conversationDto(request, created.id) });
      } catch {
        const again = await prisma.conversation.findUnique({
          where: { orgId_directKey: { orgId, directKey: key } },
          select: { id: true },
        });
        if (again) return { conversation: await conversationDto(request, again.id) };
        throw new Error('Khong tao duoc cuoc tro chuyen');
      }
    }

    if (!(await canCreateGroup(request))) {
      return reply.code(403).send({ message: 'Chi quan ly moi duoc tao nhom' });
    }
    const created = await prisma.conversation.create({
      data: {
        orgId,
        type: 'GROUP',
        name: input.name,
        createdById: me,
        members: { create: [me, ...targetIds].map((userId) => ({ userId })) },
      },
      select: { id: true },
    });
    pushTo(targetIds, 'conversation', { orgId, id: created.id });
    return reply.code(201).send({ conversation: await conversationDto(request, created.id) });
  });

  // Thêm thành viên vào nhóm (người tạo nhóm hoặc chủ sở hữu)
  app.post('/chat/conversations/:id/members', auth, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    const body = z.object({ userIds: z.array(z.string().uuid()).min(1).max(MAX_MEMBERS) }).safeParse(request.body);
    if (!params.success || !body.success) return reply.code(400).send({ message: 'Du lieu khong hop le' });
    const conv = await myConversation(request, params.data.id);
    if (!conv || conv.type !== 'GROUP') return reply.code(404).send({ message: 'Khong tim thay nhom' });
    if (conv.createdById !== request.user.sub && !orgOf(request).isOwner) {
      return reply.code(403).send({ message: 'Chi nguoi tao nhom moi them duoc thanh vien' });
    }
    const orgId = orgOf(request).orgId;
    const ids = [...new Set(body.data.userIds)];
    const valid = await prisma.membership.count({ where: { orgId, userId: { in: ids } } });
    if (valid !== ids.length) return reply.code(400).send({ message: 'Co nguoi khong thuoc to chuc nay' });
    await prisma.conversationMember.createMany({
      data: ids.map((userId) => ({ conversationId: conv.id, userId })),
      skipDuplicates: true,
    });
    pushTo(ids, 'conversation', { orgId, id: conv.id });
    return { conversation: await conversationDto(request, conv.id) };
  });

  // ===== Tin nhắn =====
  app.get('/chat/conversations/:id/messages', auth, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID khong hop le' });
    const conv = await myConversation(request, params.data.id);
    if (!conv) return reply.code(404).send({ message: 'Khong tim thay cuoc tro chuyen' });
    const { before } = z.object({ before: z.string().datetime().optional() }).parse(request.query);
    const rows = await prisma.chatMessage.findMany({
      where: { conversationId: conv.id, ...(before ? { createdAt: { lt: new Date(before) } } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: messageSelect,
    });
    const hasMore = rows.length === 50;
    return { messages: await enrich(orgOf(request).orgId, request.user.sub, rows.reverse()), hasMore };
  });

  app.post(
    '/chat/conversations/:id/messages',
    { ...auth, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const params = idParams.safeParse(request.params);
      const body = z
        .object({ body: z.string().trim().min(1).max(4000), replyToId: z.string().uuid().optional() })
        .safeParse(request.body);
      if (!params.success || !body.success) return reply.code(400).send({ message: 'Du lieu khong hop le' });
      const conv = await myConversation(request, params.data.id);
      if (!conv) return reply.code(404).send({ message: 'Khong tim thay cuoc tro chuyen' });
      if (body.data.replyToId) {
        const target = await prisma.chatMessage.findFirst({
          where: { id: body.data.replyToId, conversationId: conv.id },
          select: { id: true },
        });
        if (!target) return reply.code(400).send({ message: 'Tin nhan duoc tra loi khong ton tai' });
      }
      const row = await prisma.chatMessage.create({
        data: {
          conversationId: conv.id,
          senderId: request.user.sub,
          body: body.data.body,
          replyToId: body.data.replyToId ?? null,
        },
        select: messageSelect,
      });
      const dto = await deliver(request, conv.id, row);
      return reply.code(201).send({ message: dto });
    },
  );

  // Gửi ảnh, video, PDF, Word... (multipart: trường "body" rồi tới tệp)
  app.post(
    '/chat/conversations/:id/files',
    { ...auth, config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const params = idParams.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ message: 'ID khong hop le' });
      const conv = await myConversation(request, params.data.id);
      if (!conv) return reply.code(404).send({ message: 'Khong tim thay cuoc tro chuyen' });

      let data;
      try {
        data = await request.file();
      } catch {
        return reply.code(400).send({ message: 'Du lieu tai len khong hop le' });
      }
      if (!data) return reply.code(400).send({ message: 'Thieu tep dinh kem' });
      let buffer: Buffer;
      try {
        buffer = await data.toBuffer();
      } catch {
        return reply.code(413).send({ message: 'Tep qua lon (toi da 25MB)' });
      }
      if (data.file.truncated) return reply.code(413).send({ message: 'Tep qua lon (toi da 25MB)' });
      const field = data.fields.body;
      const text =
        field && !Array.isArray(field) && field.type === 'field' ? String(field.value ?? '').trim().slice(0, 2000) : '';

      if (!(await hasRoomFor(orgOf(request).orgId, buffer.length))) {
        return reply.code(413).send({ message: STORAGE_FULL_MESSAGE, code: 'STORAGE_FULL' });
      }
      const saved = await storeFile(buffer, data.filename);
      if (!saved) {
        return reply.code(400).send({ message: 'Chi gui duoc anh, video, PDF hoac tai lieu Word, Excel, PowerPoint' });
      }
      const row = await prisma.chatMessage.create({
        data: {
          conversationId: conv.id,
          senderId: request.user.sub,
          body: text,
          fileName: saved.name,
          fileType: saved.mime,
          fileSize: saved.size,
          filePath: saved.stored,
        },
        select: messageSelect,
      });
      const dto = await deliver(request, conv.id, row);
      return reply.code(201).send({ message: dto });
    },
  );

  // Tải tệp trong tin nhắn (chỉ thành viên cuộc trò chuyện)
  app.get('/chat/files/:id', auth, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID khong hop le' });
    const msg = await prisma.chatMessage.findFirst({
      where: {
        id: params.data.id,
        conversation: { orgId: orgOf(request).orgId, members: { some: { userId: request.user.sub } } },
      },
      select: { filePath: true, fileName: true, fileType: true },
    });
    if (!msg?.filePath || !msg.fileType) return reply.code(404).send({ message: 'Khong tim thay tep' });
    const full = path.join(CHAT_DIR, path.basename(msg.filePath));
    try {
      await stat(full);
    } catch {
      return reply.code(404).send({ message: 'Khong tim thay tep' });
    }
    const inline = msg.fileType.startsWith('image/') || msg.fileType.startsWith('video/') || msg.fileType.startsWith('audio/') || msg.fileType === 'application/pdf';
    reply.header('Content-Type', msg.fileType);
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header(
      'Content-Disposition',
      `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(msg.fileName ?? 'tep')}`,
    );
    return reply.send(createReadStream(full));
  });

  app.post('/chat/conversations/:id/read', auth, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID khong hop le' });
    const conv = await myConversation(request, params.data.id);
    if (!conv) return reply.code(404).send({ message: 'Khong tim thay cuoc tro chuyen' });
    await prisma.conversationMember.updateMany({
      where: { conversationId: conv.id, userId: request.user.sub },
      data: { lastReadAt: new Date() },
    });
    return reply.code(204).send();
  });

  // ===== Một tin nhắn (để các máy khác tải lại sau khi sửa, thu hồi, reaction, ghim) =====
  async function myMessage(request: FastifyRequest, id: string) {
    return prisma.chatMessage.findFirst({
      where: {
        id,
        conversation: { orgId: orgOf(request).orgId, members: { some: { userId: request.user.sub } } },
      },
      select: { ...messageSelect, filePath: true, conversation: { select: { type: true, createdById: true } } },
    });
  }

  app.get('/chat/messages/:id', auth, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID khong hop le' });
    const row = await myMessage(request, params.data.id);
    if (!row) return reply.code(404).send({ message: 'Khong tim thay tin nhan' });
    const [dto] = await enrich(orgOf(request).orgId, request.user.sub, [row]);
    return { message: dto };
  });

  // Sửa nội dung tin nhắn của chính mình
  app.patch('/chat/messages/:id', { ...auth, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    const body = z.object({ body: z.string().trim().min(1).max(4000) }).safeParse(request.body);
    if (!params.success || !body.success) return reply.code(400).send({ message: 'Du lieu khong hop le' });
    const row = await myMessage(request, params.data.id);
    if (!row) return reply.code(404).send({ message: 'Khong tim thay tin nhan' });
    if (row.senderId !== request.user.sub) return reply.code(403).send({ message: 'Chi sua duoc tin nhan cua minh' });
    if (row.deletedAt) return reply.code(409).send({ message: 'Tin nhan da bi thu hoi' });
    await prisma.chatMessage.update({ where: { id: row.id }, data: { body: body.data.body, editedAt: new Date() } });
    await notifyUpdate(request, row.conversationId, row.id);
    const fresh = await myMessage(request, row.id);
    const [dto] = await enrich(orgOf(request).orgId, request.user.sub, [fresh!]);
    return { message: dto };
  });

  // Thu hồi tin nhắn: người gửi, hoặc người tạo nhóm / chủ sở hữu trong nhóm
  app.delete('/chat/messages/:id', auth, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID khong hop le' });
    const row = await myMessage(request, params.data.id);
    if (!row) return reply.code(404).send({ message: 'Khong tim thay tin nhan' });
    const me = request.user.sub;
    const moderator =
      row.conversation.type === 'GROUP' && (row.conversation.createdById === me || orgOf(request).isOwner);
    if (row.senderId !== me && !moderator) return reply.code(403).send({ message: 'Khong co quyen thu hoi tin nhan nay' });
    if (!row.deletedAt) {
      await prisma.chatMessage.update({
        where: { id: row.id },
        data: { deletedAt: new Date(), body: '', pinnedAt: null, pinnedById: null, fileName: null, fileType: null, fileSize: null, filePath: null },
      });
      if (row.filePath) await rm(path.join(CHAT_DIR, path.basename(row.filePath)), { force: true }).catch(() => undefined);
      await prisma.messageReaction.deleteMany({ where: { messageId: row.id } });
    }
    await notifyUpdate(request, row.conversationId, row.id);
    return reply.code(204).send();
  });

  // Thả / bỏ reaction (bấm lần nữa để bỏ)
  app.post('/chat/messages/:id/reactions', auth, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    const body = z.object({ emoji: z.enum(EMOJIS) }).safeParse(request.body);
    if (!params.success || !body.success) return reply.code(400).send({ message: 'Du lieu khong hop le' });
    const row = await myMessage(request, params.data.id);
    if (!row || row.deletedAt) return reply.code(404).send({ message: 'Khong tim thay tin nhan' });
    const where = { messageId_userId_emoji: { messageId: row.id, userId: request.user.sub, emoji: body.data.emoji } };
    const had = await prisma.messageReaction.findUnique({ where });
    if (had) await prisma.messageReaction.delete({ where });
    else await prisma.messageReaction.create({ data: { messageId: row.id, userId: request.user.sub, emoji: body.data.emoji } });
    await notifyUpdate(request, row.conversationId, row.id);
    return reply.code(204).send();
  });

  // Ghim / bỏ ghim tin nhắn (mọi thành viên của cuộc trò chuyện)
  app.post('/chat/messages/:id/pin', auth, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID khong hop le' });
    const row = await myMessage(request, params.data.id);
    if (!row || row.deletedAt) return reply.code(404).send({ message: 'Khong tim thay tin nhan' });
    const pinned = row.pinnedAt === null;
    await prisma.chatMessage.update({
      where: { id: row.id },
      data: { pinnedAt: pinned ? new Date() : null, pinnedById: pinned ? request.user.sub : null },
    });
    await notifyUpdate(request, row.conversationId, row.id);
    return reply.code(204).send();
  });

  // Tin nhắn đã ghim của một cuộc trò chuyện
  app.get('/chat/conversations/:id/pins', auth, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID khong hop le' });
    const conv = await myConversation(request, params.data.id);
    if (!conv) return reply.code(404).send({ message: 'Khong tim thay cuoc tro chuyen' });
    const rows = await prisma.chatMessage.findMany({
      where: { conversationId: conv.id, pinnedAt: { not: null }, deletedAt: null },
      orderBy: { pinnedAt: 'desc' },
      take: 50,
      select: messageSelect,
    });
    return { messages: await enrich(orgOf(request).orgId, request.user.sub, rows) };
  });

  // Ảnh, video, tệp đã gửi trong một cuộc trò chuyện
  app.get('/chat/conversations/:id/files', auth, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID khong hop le' });
    const conv = await myConversation(request, params.data.id);
    if (!conv) return reply.code(404).send({ message: 'Khong tim thay cuoc tro chuyen' });
    const rows = await prisma.chatMessage.findMany({
      where: { conversationId: conv.id, fileType: { not: null }, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: messageSelect,
    });
    return { messages: await enrich(orgOf(request).orgId, request.user.sub, rows) };
  });

  // Tìm tin nhắn: trong một cuộc trò chuyện (conversationId) hoặc trong tất cả cuộc trò chuyện của mình
  app.get('/chat/search', { ...auth, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (request) => {
    const q = z
      .object({ q: z.string().trim().min(2).max(100), conversationId: z.string().uuid().optional() })
      .parse(request.query);
    const orgId = orgOf(request).orgId;
    const rows = await prisma.chatMessage.findMany({
      where: {
        deletedAt: null,
        body: { contains: q.q, mode: 'insensitive' },
        conversation: {
          orgId,
          members: { some: { userId: request.user.sub } },
          ...(q.conversationId ? { id: q.conversationId } : {}),
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
      select: messageSelect,
    });
    const messages = await enrich(orgId, request.user.sub, rows);
    const convIds = [...new Set(rows.map((r) => r.conversationId))];
    const names = new Map<string, string>();
    for (const id of convIds) names.set(id, (await conversationDto(request, id)).name);
    return { results: messages.map((m) => ({ ...m, conversationName: names.get(m.conversationId) ?? '' })) };
  });

  // ===== Quản lý nhóm: đổi tên, bớt thành viên, rời nhóm =====
  async function groupManager(request: FastifyRequest, id: string) {
    const conv = await myConversation(request, id);
    if (!conv || conv.type !== 'GROUP') return { conv: null, canManage: false };
    return { conv, canManage: conv.createdById === request.user.sub || orgOf(request).isOwner };
  }

  app.patch('/chat/conversations/:id', auth, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    const body = z.object({ name: z.string().trim().min(1).max(80) }).safeParse(request.body);
    if (!params.success || !body.success) return reply.code(400).send({ message: 'Du lieu khong hop le' });
    const { conv, canManage } = await groupManager(request, params.data.id);
    if (!conv) return reply.code(404).send({ message: 'Khong tim thay nhom' });
    if (!canManage) return reply.code(403).send({ message: 'Chi nguoi tao nhom moi doi duoc ten' });
    await prisma.conversation.update({ where: { id: conv.id }, data: { name: body.data.name } });
    pushTo(await membersOf(conv.id), 'conversation', { orgId: orgOf(request).orgId, id: conv.id });
    return { conversation: await conversationDto(request, conv.id) };
  });

  app.delete('/chat/conversations/:id/members/:userId', auth, async (request, reply) => {
    const params = z.object({ id: z.string().uuid(), userId: z.string().uuid() }).safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID khong hop le' });
    const { conv, canManage } = await groupManager(request, params.data.id);
    if (!conv) return reply.code(404).send({ message: 'Khong tim thay nhom' });
    if (!canManage) return reply.code(403).send({ message: 'Chi nguoi tao nhom moi xoa duoc thanh vien' });
    if (params.data.userId === conv.createdById) {
      return reply.code(409).send({ message: 'Khong the xoa nguoi tao nhom' });
    }
    await prisma.conversationMember.deleteMany({ where: { conversationId: conv.id, userId: params.data.userId } });
    const orgId = orgOf(request).orgId;
    pushTo([...(await membersOf(conv.id)), params.data.userId], 'conversation', { orgId, id: conv.id });
    return { conversation: await conversationDto(request, conv.id) };
  });

  app.post('/chat/conversations/:id/leave', auth, async (request, reply) => {
    const params = idParams.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: 'ID khong hop le' });
    const { conv } = await groupManager(request, params.data.id);
    if (!conv) return reply.code(404).send({ message: 'Khong tim thay nhom' });
    const me = request.user.sub;
    await prisma.conversationMember.deleteMany({ where: { conversationId: conv.id, userId: me } });
    const rest = await prisma.conversationMember.findMany({
      where: { conversationId: conv.id },
      orderBy: { createdAt: 'asc' },
      select: { userId: true },
    });
    const orgId = orgOf(request).orgId;
    if (rest.length === 0) {
      await prisma.conversation.delete({ where: { id: conv.id } });
    } else {
      // Người tạo nhóm rời đi thì quyền quản lý nhóm chuyển cho thành viên lâu nhất còn lại
      if (conv.createdById === me) {
        await prisma.conversation.update({ where: { id: conv.id }, data: { createdById: rest[0].userId } });
      }
      pushTo(rest.map((r) => r.userId), 'conversation', { orgId, id: conv.id });
    }
    return reply.code(204).send();
  });

  // ===== Gọi thoại / video (WebRTC): máy chủ chỉ chuyển tín hiệu giữa hai người =====
  const signalSchema = z.object({
    conversationId: z.string().uuid(),
    type: z.enum(['invite', 'accept', 'reject', 'offer', 'answer', 'ice', 'hangup']),
    video: z.boolean().optional(),
    data: z.unknown().optional(),
  });

  app.post(
    '/chat/call/signal',
    { ...auth, config: { rateLimit: { max: 300, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const parsed = signalSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send(formatIssues(parsed.error));
      const conv = await myConversation(request, parsed.data.conversationId);
      if (!conv || conv.type !== 'DIRECT') {
        return reply.code(404).send({ message: 'Chi goi duoc trong cuoc tro chuyen rieng' });
      }
      const peers = (await membersOf(conv.id)).filter((id) => id !== request.user.sub);
      const prof = await profiles(orgOf(request).orgId, [request.user.sub]);
      if (parsed.data.type === 'invite' && !peers.some((id) => isOnline(id))) {
        return reply.code(409).send({ message: 'Nguoi nay dang khong truc tuyen' });
      }
      pushTo(peers, 'call', {
        orgId: orgOf(request).orgId,
        conversationId: conv.id,
        from: request.user.sub,
        fromName: prof.get(request.user.sub)?.name ?? 'Người dùng',
        type: parsed.data.type,
        video: parsed.data.video ?? false,
        data: parsed.data.data ?? null,
      });
      return reply.code(204).send();
    },
  );
}
