import type { AdminOrg } from '../api/admin';

export default function OrgStats({ orgs }: { orgs: AdminOrg[] }) {
  const count = (plan: string) => orgs.filter((o) => o.plan === plan).length;
  const locked = orgs.filter((o) => o.status === 'SUSPENDED').length;
  const tiles: { label: string; value: number; tone?: string }[] = [
    { label: 'Tổng doanh nghiệp', value: orgs.length },
    { label: 'Đang dùng thử', value: count('TRIAL') },
    { label: 'Đã thanh toán', value: count('PAID') },
    { label: 'Hết hạn', value: count('EXPIRED'), tone: 'warn' },
    { label: 'Đang bị khóa', value: locked, tone: 'bad' },
  ];
  return (
    <div className="admin-stats">
      {tiles.map((t) => (
        <div key={t.label} className={`admin-stat ${t.tone ? `admin-stat--${t.tone}` : ''}`}>
          <div className="admin-stat-num">{t.value}</div>
          <div className="admin-stat-label">{t.label}</div>
        </div>
      ))}
    </div>
  );
}