// Who sits in each vehicle a player can see, so their client draws them in their seats (client
// render/seated.ts): drivers and passengers, players and everyone else, in closed cars, buses and
// cabs as well as open ones. People on a saddle (a bike, a horse) are sent as peds of their own
// (systems/snapshot.ts) and left out here. Sent only when it changes (who's in, or the vehicle coming
// back into view) and on every full snapshot: it changes far less often than where the car is.
import type { Player, Vehicle } from '../entities';
import type { World } from '../world';

/** [vehicle, then for each seat up to the last one taken: ped, archetype, resident (0: none)], ped 0
 *  for an empty seat. Just [vehicle] once it's empty. */
export function occupantRow(w: World, v: Vehicle, previous?: number[]): number[] {
  const saddles = v.spec.saddles?.length ?? 0;
  // Empty rear seats dominate the fleet. Omit their triples before allocating.
  let last = v.seats.length - 1;
  while (last >= saddles && (!v.seats[last] || !w.peds.has(v.seats[last]))) last--;
  if (last < saddles) return previous?.length === 1 && previous[0] === v.id ? previous : [v.id];
  // A rider often stays in the same seat for hundreds of snapshots. Keep
  // the old immutable row until a seat differs, then copy just the prefix.
  let row = previous?.length === 1 + 3 * (last + 1) && previous[0] === v.id ? previous : [v.id];
  for (let seat = 0; seat <= last; seat++) {
    const pid = v.seats[seat];
    const p = pid && seat >= saddles ? w.peds.get(pid) : undefined;
    const id = p ? p.id : 0, arch = p ? p.arch : 0, resident = p?.resident?.id ?? 0;
    if (row === previous) {
      const i = 1 + seat * 3;
      if (row[i] === id && row[i + 1] === arch && row[i + 2] === resident) continue;
      row = row.slice(0, i);
    }
    row.push(id, arch, resident);
  }
  return row;
}

/** The rows that have changed since this player was last sent them (all on a full snapshot); the
 *  vehicles not in `rows` are forgotten, so they're sent again when they come back into view. */
export function occupantDelta(pl: Player, rows: number[][], full: boolean): number[][] {
  const before = pl.sentOcc;
  // Exact identity at every key proves the entire previous baseline still
  // applies. Occupant rows have one unique key per visible vehicle.
  if (!full && before && before.size === rows.length) {
    let i = 0;
    while (i < rows.length && before.get(rows[i][0]) === rows[i]) i++;
    if (i === rows.length) return [];
  }
  const next = new Map<number, number[]>();
  const out: number[][] = [];
  for (const r of rows) {
    next.set(r[0], r);
    // A vehicle first seen empty needs nothing sent: the client starts it empty.
    const was = before?.get(r[0]);
    let changed = was?.length !== r.length;
    if (was && was !== r && !changed) for (let i = 1; i < r.length; i++) {
      if (was[i] !== r[i]) { changed = true; break; }
    }
    if (full ? r.length > 1 || changed : changed && (was !== undefined || r.length > 1)) out.push(r);
  }
  pl.sentOcc = next;
  return out;
}
