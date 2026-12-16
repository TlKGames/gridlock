export interface Hearing {
  id: string;
  court: string;
  place: number;
  day: number;
  date: string;
  open: boolean;
  status: 'remand' | 'released' | 'warrant' | 'missed' | 'pleaded' | 'convicted' | 'acquitted' | 'served' | 'escaped' | 'revoked';
  days: number;
  charges: Record<string, number>;
  reports: number;
  record: number;
  bail: number;
  paid?: number;
  full?: boolean;
}

export const onRelease = (h?: Hearing) => h?.status === 'released' || h?.status === 'warrant';
export const pendingHearing = (h?: Hearing) => h?.status === 'remand' || h?.status === 'released';
export const pleaDays = (days: number) => Math.max(1, Math.floor(days / 2));
export function courtNotice(h?: Hearing): string {
  if (h?.status === 'warrant') return 'Bench warrant · Bail forfeited';
  if (!h || !pendingHearing(h)) return '';
  return 'Court ' + (h.open ? 'today by 5 PM' : h.date + ' · 9 AM–5 PM');
}
