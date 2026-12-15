// The patch notes for the front end's menus (front/cards.ts, front/screens/main.ts). The changelog
// holds every update since the first, hundreds of kilobytes of text, so it isn't part of the menu's
// own code: it's fetched once the menu is up (lobby.ts), and the What's new row, the news card and
// the unread count fill in when it lands.
import type { ChangeEntry } from '../changelog';

type Notes = typeof import('../changelog');
let notes: Notes | null = null;
let loading: Promise<Notes> | null = null;

const SEEN_KEY = 'gridlock.changelogSeen';

/** The newest update opened in What's new (0: none recorded). */
export function seen(): number {
  try { return Number(localStorage.getItem(SEEN_KEY)) || 0; } catch { return 0; }
}

/** What's new was opened: everything so far counts as seen. */
export function markSeen(): void {
  try { localStorage.setItem(SEEN_KEY, String(notes?.CHANGELOG[0]?.id ?? 0)); } catch { /* private mode */ }
}

/** Fetches the changelog (once); a failed fetch is forgotten, so the next call tries again. A first
 *  visit has nothing new to show: everything so far counts as seen. */
export function loadNews(): Promise<Notes> {
  return (loading ??= import('../changelog').then((m) => {
    notes = m;
    try { if (localStorage.getItem(SEEN_KEY) === null) markSeen(); } catch { /* private mode */ }
    return m;
  }).catch((e: unknown) => { loading = null; throw e; }));
}

/** Updates not seen yet (since What's new was last opened); 0 until the changelog has arrived. */
export function unseen(): number {
  const s = seen();
  return s ? allUpdates().filter((e) => e.id > s).length : 0;
}

/** Pinned first, then newest first; empty until the changelog has arrived. */
export function news(): ChangeEntry[] { return notes?.NEWS ?? []; }

/** Every update, newest first; empty until the changelog has arrived. */
export function allUpdates(): ChangeEntry[] { return notes?.CHANGELOG ?? []; }
