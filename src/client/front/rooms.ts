// The games the front end lists as the server sees them now (/api/rooms): public games
// (Multiplayer), and the character's own games (Games › Your games; the list of which each
// character keeps: lobby/characterStore.ts gamesOf).
import type { RoomListing } from '../../shared/protocol';
import { api } from '../lobby/account';

/** Public games, or (with codes) those games whether public or not; [] when the server can't be reached. */
export async function fetchRooms(codes?: string[]): Promise<RoomListing[]> {
  try {
    const q = codes ? `?codes=${encodeURIComponent(codes.join(','))}` : '';
    const r = await fetch(`/api/rooms${q}`);
    return r.ok ? (await r.json()) as RoomListing[] : [];
  } catch { return []; }
}

/** Which of a character's games they host, and which their host deleted (server/deleteGame.ts);
 *  null when the server can't be reached. */
export async function fetchAbout(id: string, codes: string[]): Promise<{ hosted: string[]; gone: string[] } | null> {
  if (!codes.length) return { hosted: [], gone: [] };
  try {
    const r = await fetch(`/api/games/about?id=${encodeURIComponent(id)}&codes=${encodeURIComponent(codes.join(','))}`);
    return r.ok ? (await r.json()) as { hosted: string[]; gone: string[] } : null;
  } catch { return null; }
}

/** One thing a character holds in a game (server/holdings.ts). */
export interface Held { kind: string; name: string; value: number }

/** What the character holds in each of its games, by code, as of each one's last save; null when
 *  the server can't say. */
export async function fetchHoldings(id: string): Promise<Record<string, Held[]> | null> {
  const r = await api<{ games?: Record<string, Held[]> }>(`/api/characters/holdings?id=${encodeURIComponent(id)}`);
  return r.games ?? null;
}

/** What's held in a game as lines to show: places first, dearest first, then cars and things. */
export function heldLines(held: Held[]): string[] {
  const money = (n: number) => `$${n.toLocaleString('en-US')}`;
  const cars = held.filter((h) => h.kind === 'car').map((h) => h.name);
  return [
    ...held.filter((h) => h.kind !== 'car' && h.kind !== 'things').map((h) => (h.value ? `${h.name} (${money(h.value)})` : h.name)),
    ...(cars.length ? [`${cars.length === 1 ? 'A car' : `${cars.length} cars`}: ${cars.join(', ')}`] : []),
    ...held.filter((h) => h.kind === 'things').map((h) => h.name),
  ];
}

/** Asks the server to delete a game its host started: null when it's gone, or why not. */
export async function requestDelete(code: string, id: string, name: string): Promise<string | null> {
  const result = await api<{ ok?: boolean }>('/api/games/delete', 'POST', { code, id, name });
  return result.ok ? null : result.error ?? "That game couldn't be deleted just now.";
}

/** A list that refreshes itself every few seconds while its screen is up; `changed` once per new list. */
export class LiveRooms {
  rooms: RoomListing[] = [];
  loaded = false;
  private next = 0;
  private key = '';
  private dirty = false;

  constructor(private codes?: () => string[]) {}

  /** For a screen's tick(): asks again when due; true when the list has changed since last asked. */
  tick(): boolean {
    const now = performance.now();
    if (now >= this.next) {
      this.next = now + 3000;
      const codes = this.codes?.();
      void (codes && !codes.length ? Promise.resolve([]) : fetchRooms(codes)).then((rooms) => {
        const key = JSON.stringify(rooms);
        if (key !== this.key || !this.loaded) { this.key = key; this.rooms = rooms; this.dirty = true; }
        this.loaded = true;
      });
    }
    const d = this.dirty;
    this.dirty = false;
    return d;
  }
}
