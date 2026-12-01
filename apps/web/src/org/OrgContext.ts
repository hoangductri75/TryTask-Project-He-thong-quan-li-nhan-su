import { createContext } from 'react';
import type { OrgSummary } from '../api/orgs';

export type OrgContextValue = {
  orgs: OrgSummary[]; // các tổ chức của tôi
  current: OrgSummary | null; // tổ chức đang chọn (kèm quyền của tôi trong đó)
  loading: boolean;
  selectOrg: (id: string) => void;
  reload: () => void;
};

export const OrgContext = createContext<OrgContextValue | null>(null);