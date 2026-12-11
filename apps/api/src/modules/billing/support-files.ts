import '@fastify/multipart';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { prisma } from '../../lib/prisma.js';

// Thư mục lưu tệp (đổi bằng biến môi trường UPLOAD_DIR khi triển khai)
export const UPLOAD_ROOT = process.env.UPLOAD_DIR ?? path.resolve(process.cwd(), 'uploads');
const SUPPORT_DIR = path.join(UPLOAD_ROOT, 'support');

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};

// Nhận dạng loại tệp bằng nội dung thật, không tin tên tệp hay loại do người dùng khai
export function sniffMime(b: Buffer): string | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.subarray(0, 4).toString('ascii') === 'GIF8') return 'image/gif';
  if (b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  if (b.subarray(4, 8).toString('ascii') === 'ftyp') {
    return b.subarray(8, 10).toString('ascii') === 'qt' ? 'video/quicktime' : 'video/mp4';
  }
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'video/webm';
  return null;
}

export function supportFilePath(stored: string): string {
  return path.join(SUPPORT_DIR, path.basename(stored));
}

async function saveSupportFile(buffer: Buffer, originalName: string) {
  const mime = sniffMime(buffer);
  if (!mime) return null;
  const ext = EXTENSIONS[mime];
  const stored = `${randomUUID()}.${ext}`;
  await mkdir(SUPPORT_DIR, { recursive: true });
  await writeFile(path.join(SUPPORT_DIR, stored), buffer);
  const cleanName = originalName.replace(/[^\p{L}\p{N} ._-]/gu, '_').slice(0, 120);
  return { mime, stored, size: buffer.length, name: cleanName || `tep.${ext}` };
}

// Nhận một tin nhắn có tệp đính kèm (multipart: trường "body" rồi tới tệp)
export async function receiveSupportUpload(
  request: FastifyRequest,
  reply: FastifyReply,
  orgId: string,
  fromPlatform: boolean,
) {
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
    field && !Array.isArray(field) && field.type === 'field'
      ? String(field.value ?? '').trim().slice(0, 2000)
      : '';

  const saved = await saveSupportFile(buffer, data.filename);
  if (!saved) {
    return reply.code(400).send({ message: 'Chi gui duoc anh (JPG, PNG, WEBP, GIF) hoac video (MP4, WEBM, MOV)' });
  }

  await prisma.supportMessage.create({
    data: {
      orgId,
      senderId: request.user.sub,
      fromPlatform,
      body: text,
      fileName: saved.name,
      fileType: saved.mime,
      fileSize: saved.size,
      filePath: saved.stored,
    },
  });
  return reply.code(204).send();
}

type MessageRow = {
  id: string;
  fromPlatform: boolean;
  body: string;
  createdAt: Date;
  fileName: string | null;
  fileType: string | null;
  fileSize: number | null;
};

export const messageSelect = {
  id: true,
  fromPlatform: true,
  body: true,
  createdAt: true,
  fileName: true,
  fileType: true,
  fileSize: true,
} as const;

export function toMessageDto(r: MessageRow) {
  return {
    id: r.id,
    fromPlatform: r.fromPlatform,
    body: r.body,
    createdAt: r.createdAt,
    file: r.fileType
      ? { name: r.fileName ?? 'tep', type: r.fileType, size: r.fileSize ?? 0 }
      : null,
  };
}