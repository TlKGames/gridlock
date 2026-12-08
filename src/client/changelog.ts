// Newest updates first. Earlier entries are preserved byte-for-byte in changelogHistory.ts.
import { CHANGELOG as HISTORY, type ChangeEntry } from './changelogHistory';
export type { ChangeEntry } from './changelogHistory';

export const CHANGELOG: ChangeEntry[] = [
  { id: 518, date: '2026-12-07', title: 'Fairer multiplayer and safer owned items', items: [
    'Sending extra or repeated control messages no longer makes a character move or cycle weapons faster. Delayed inputs can still catch up within a short allowance.',
    'Bought equipment inside a found bag is kept when a game is deleted or its world resets.',
    'Outstanding full-bail refunds are returned when a game is deleted or reset. Bondsman fees remain nonrefundable.',
    'A duplicate gun only changes hands when there is room for all its attachments. A blocked trade keeps your money and equipment unchanged.',
    'Insurance keeps replacement claims beyond the old 20-claim limit, including after saving and rejoining.',
    'No world wipe or new character is needed. Items or money already lost before this update are not recreated.',
  ] },
  { id: 517, date: '2026-12-07', title: 'Cleaner passing at the speedway', items: [
    'Computer racers choose passing lanes from their actual position on the course instead of repeatedly moving their target toward the wall.',
    'Drivers check for cars alongside and slow down behind blocked traffic until they have room to pass.',
    'Race damage, lap counting, prizes and best-lap records keep their existing rules.',
  ] },
  { id: 516, date: '2026-12-07', title: 'Stability patch: safer sessions and saves', items: [
    'Fixed network-message and radio-file errors that could shut down the server and interrupt everyone.',
    'Severely backed-up connections disconnect instead of silently missing updates and showing an out-of-sync world. Rejoin the game to continue.',
    'Busy hosts limit how many games can open at once. You may be asked to try again later; games already running still accept players when they have room.',
    'Older character imports can retry after a temporary browser storage failure instead of being marked complete too early.',
    'Horse equipment and grooming kits are now included in browser character saves and follow your character between games.',
    'Requests for game files are restricted to the game assets folder, protecting other files on the host.',
    'No world wipe or new character is needed. Combat, driving and progression rules are unchanged.',
    'The latest patch notes now appear in What\'s new and the title screen news, including updates added after the older changelog was archived.',
  ] },
  { id: 515, date: '2026-12-07', title: 'Safer connections and more reliable character saves', items: [
    'A broken connection no longer takes down other games. Severely backed-up connections disconnect instead of silently losing updates.',
    'Busy servers limit how many games can start at once, while players can still join games that are already running.',
    'Older character imports can retry after a storage failure. Horse equipment and grooming kits stay with your character between games.',
  ] },
  ...HISTORY,
];

/** Build the displayed news from every entry, not just the archived history. Keep pinned updates first. */
export const NEWS: ChangeEntry[] = [...CHANGELOG.filter((e) => e.pinned), ...CHANGELOG.filter((e) => !e.pinned)];
