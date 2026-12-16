export const NOTE_LIMIT = 80;
export const PAGE_SIZE = 6;
export type OMeQuery =
  | { op: 'history' | 'requests'; before?: number }
  | { op: 'ask'; id: string; payer: string; amount: number; note: string }
  | { op: 'accept' | 'decline'; id: string };
export type OMeCommand = { t: 'ome' } & (OMeQuery | { op: 'people' });
export interface Peer { id: string; name: string }
export interface Entry {
  id: string; peer: Peer; amount: number; note: string;
  incoming: boolean; status: 'pending' | 'paid' | 'declined';
  at: number; cursor: number;
}
export interface OMePage { entries: Entry[]; next?: number }
export type OMeReply = { t: 'ome' } & (
  | { op: 'people'; people: Peer[] }
  | ({ op: 'requests' | 'history' } & OMePage)
  | { op: 'result'; text: string; error?: boolean }
);
export function cleanNote(raw: unknown): string | null {
  if (raw === undefined) return '';
  if (typeof raw !== 'string' || raw.length > NOTE_LIMIT || /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(raw)) return null;
  return raw.trim();
}
