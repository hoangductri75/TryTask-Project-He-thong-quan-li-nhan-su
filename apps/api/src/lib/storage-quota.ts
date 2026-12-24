import { prisma } from './prisma.js';

const GB = 1024 * 1024 * 1024;

// Dung lượng lưu trữ tệp (chat + công việc) theo gói nhân viên. Sửa số ở đây khi muốn đổi hạn mức.
const GB_BY_TIER: { maxEmployees: number; gb: number }[] = [
  { maxEmployees: 50, gb: 2 },
  { maxEmployees: 100, gb: 5 },
  { maxEmployees: 200, gb: 10 },
  { maxEmployees: 300, gb: 20 },
  { maxEmployees: 600, gb: 50 },
  { maxEmployees: 1000, gb: 100 },
];

export const STORAGE_FULL_MESSAGE = 'Dung luong luu tru cua to chuc da day';

export function storageLimitBytes(maxEmployees: number): number {
  const tier = GB_BY_TIER.find((t) => maxEmployees <= t.maxEmployees) ?? GB_BY_TIER[GB_BY_TIER.length - 1];
  return tier.gb * GB;
}

// Tổng dung lượng tệp tổ chức đang dùng: tệp trong tin nhắn chưa thu hồi và tệp đính kèm công việc
export async function orgStorageUsed(orgId: string): Promise<number> {
  const [chat, tasks, photos] = await Promise.all([
    prisma.chatMessage.aggregate({
      _sum: { fileSize: true },
      where: { conversation: { orgId }, filePath: { not: null } },
    }),
    prisma.taskAttachment.aggregate({ _sum: { fileSize: true }, where: { task: { orgId } } }),
    prisma.attendancePhoto.aggregate({ _sum: { fileSize: true }, where: { orgId } }),
  ]);
  return (chat._sum.fileSize ?? 0) + (tasks._sum.fileSize ?? 0) + (photos._sum.fileSize ?? 0);
}

export async function storageStatus(orgId: string) {
  const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { maxEmployees: true } });
  const limit = storageLimitBytes(org?.maxEmployees ?? 50);
  const used = await orgStorageUsed(orgId);
  return { used, limit };
}

// true nếu thêm một tệp nữa vẫn còn trong hạn mức
export async function hasRoomFor(orgId: string, incomingBytes: number): Promise<boolean> {
  const { used, limit } = await storageStatus(orgId);
  return used + incomingBytes <= limit;
}
