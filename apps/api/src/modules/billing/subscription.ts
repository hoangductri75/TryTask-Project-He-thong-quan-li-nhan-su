export type BillingFields = {
  isDefault: boolean;
  trialEndsAt: Date;
  paidUntil: Date | null;
};

export type Plan = 'FREE' | 'TRIAL' | 'PAID' | 'EXPIRED';

// Hạn dùng = ngày muộn hơn giữa hết dùng thử và hết hạn đã trả tiền. Tổ chức mặc định (demo) miễn phí mãi.
export function accessUntilOf(o: BillingFields): Date | null {
  if (o.isDefault) return null;
  return new Date(Math.max(o.trialEndsAt.getTime(), o.paidUntil?.getTime() ?? 0));
}

export function subscriptionPlan(o: BillingFields, now = new Date()): Plan {
  const until = accessUntilOf(o);
  if (!until) return 'FREE';
  if (now.getTime() > until.getTime()) return 'EXPIRED';
  return o.paidUntil && o.paidUntil.getTime() > o.trialEndsAt.getTime() ? 'PAID' : 'TRIAL';
}

// Tổ chức đang bị chặn không? Do chủ ứng dụng khóa, hoặc do hết hạn sử dụng.
export function blockInfo(
  o: BillingFields & { status: string; suspendedReason: string | null },
): { kind: 'SUSPENDED' | 'EXPIRED'; suspendedReason: string | null } | null {
  if (o.status === 'SUSPENDED') return { kind: 'SUSPENDED', suspendedReason: o.suspendedReason };
  if (subscriptionPlan(o) === 'EXPIRED') {
    return { kind: 'EXPIRED', suspendedReason: 'Het han su dung. Vui long gia han de tiep tuc.' };
  }
  return null;
}