import { useContext } from 'react';
import { OrgContext } from './OrgContext';

export function useOrg() {
  const ctx = useContext(OrgContext);
  if (!ctx) throw new Error('useOrg phai duoc dung ben trong OrgProvider');
  return ctx;
}