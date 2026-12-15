import { apiFetch } from './http';

export type Tier = { maxEmployees: number; pricePerMonth: number };
export type Plans = { tiers: Tier[]; discounts: { months: number; percent: number }[] };

export type PaymentItem = {
  id: string;
  months: number;
  maxEmployees: number;
  amount: number;
  discountPercent: number;
  status: string; // PENDING | CONFIRMED | REJECTED
  rejectReason: string | null;
  note: string | null;
  createdAt: string;
  reviewedAt: string | null;
};

export type BillingInfo = {
  org: {
    id: string;
    name: string;
    plan: string;
    trialEndsAt: string;
    paidUntil: string | null;
    accessUntil: string | null;
    maxEmployees: number;
    isDefault: boolean;
  };
  employeeCount: number;
  storage: { used: number; limit: number };
  payments: PaymentItem[];
};

export function getPlans(signal?: AbortSignal) {
  return apiFetch<Plans>('/billing/plans', { signal });
}

export function getBilling(orgId: string, signal?: AbortSignal) {
  return apiFetch<BillingInfo>(`/orgs/${orgId}/billing`, { signal });
}

export function createPayment(
  orgId: string,
  input: { months: number; maxEmployees: number; note?: string; billImage: string },
) {
  return apiFetch<{ id: string }>(`/orgs/${orgId}/payments`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}