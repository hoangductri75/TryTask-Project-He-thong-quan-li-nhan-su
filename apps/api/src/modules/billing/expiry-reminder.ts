import { env } from '../../config/env.js';
import { sendMail } from '../../lib/mailer.js';
import { prisma } from '../../lib/prisma.js';
import { accessUntilOf } from './subscription.js';

const DAY = 24 * 60 * 60 * 1000;
const sent = new Map<string, string>(); // orgId -> "hạn|mốc" đã gửi

async function runOnce(): Promise<void> {
  const orgs = await prisma.organization.findMany({ where: { isDefault: false, status: 'ACTIVE' } });

  for (const org of orgs) {
    try {
      const until = accessUntilOf(org);
      if (!until) continue;
      const end = new Date(until);
      const left = Math.ceil((end.getTime() - Date.now()) / DAY);
      if (left < 0 || left > 7) continue;

      const threshold = left <= 1 ? 1 : left <= 3 ? 3 : 7;
      const key = `${end.toISOString()}|${threshold}`;
      if (sent.get(org.id) === key) continue;

      const owner = await prisma.membership.findFirst({
        where: { orgId: org.id, role: { isOwner: true } },
        select: { user: { select: { email: true } } },
      });
      const to = owner?.user.email;
      if (!to) continue;

      const when = end.toLocaleDateString('vi-VN');
      await sendMail({
        to,
        subject: `[TryTask] Tổ chức "${org.name}" sắp hết hạn sử dụng`,
        text: [
          `Xin chào,`,
          ``,
          `Gói sử dụng của tổ chức "${org.name}" sẽ hết hạn vào ngày ${when} (còn khoảng ${Math.max(left, 0)} ngày).`,
          `Sau ngày này tổ chức sẽ bị khóa cho đến khi bạn gia hạn.`,
          ``,
          `Gia hạn tại: ${env.APP_URL}/billing`,
          ``,
          `TryTask`,
        ].join('\n'),
      });
      sent.set(org.id, key);
    } catch (err) {
      console.error('Loi gui email nhac han:', err instanceof Error ? err.message : err);
    }
  }
}

export function startExpiryReminders(): void {
  const first = setTimeout(() => void runOnce(), 30_000);
  const loop = setInterval(() => void runOnce(), 6 * 60 * 60 * 1000);
  first.unref();
  loop.unref();
}