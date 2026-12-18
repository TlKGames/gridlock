// Where items come from and where they lie: what turns up on a body, in a trunk, a safe or the
// street (packs ITEMS `found`, RULES.loot), and things dropped on the ground as pickups.
import { ITEMS, RULES } from '../../../shared/packs';
import type { LootSource } from '../../../shared/packs/types';
import { PK } from '../../../shared/protocol';
import type { Rng } from '../../../shared/rng';
import type { Pickup } from '../entities';
import type { World } from '../world';
import { isBought, isGun, type Thing } from './gear';
import { saveGrid } from './gearSave';

/** Some of one item: how many, a key's car, whether it was bought. */
export interface Stack { i: number; n: number; vin?: string; bought?: true }

/** What turns up at a source: maybe nothing, else one to RULES.loot's most items, by their weights. */
export function roll(rng: Rng, source: LootSource): Stack[] {
  const [chance, most] = RULES.loot[source];
  const table = ITEMS.flatMap((it, i) => (it.found?.[source] ? [{ i, w: it.found[source]! }] : []));
  if (!table.length || rng.next() >= chance) return [];
  const total = table.reduce((s, e) => s + e.w, 0);
  const out: Stack[] = [];
  const count = 1 + Math.floor(rng.next() * most);
  for (let k = 0; k < count; k++) {
    let r = rng.next() * total;
    const pick = table.find((e) => (r -= e.w) < 0) ?? table[table.length - 1];
    const had = out.find((s) => s.i === pick.i);
    if (had) had.n++; else out.push({ i: pick.i, n: 1 });
  }
  return out;
}

/** A thing you dropped on purpose stays where it fell while you stand there: it's yours to pick up
 *  again once you've stepped `reach` m and a little off it. Whether to leave it be. */
export function leftWhereDropped(pk: Pickup, pid: number, x: number, y: number, reach: number): boolean {
  if (pk.droppedBy !== pid) return false;
  if (Math.abs(pk.x - x) > reach + 0.4 || Math.abs(pk.y - y) > reach + 0.4) pk.droppedBy = undefined;
  return true;
}

/** Items left on the ground, one pickup a row, a little apart. */
export function drop(w: World, x: number, y: number, stacks: readonly Stack[], life = RULES.itemPickupLife): number[] {
  return dropThings(w, x, y, stacks.map((s) => ({ u: 0, ...s })), life);
}

/** Things off someone (items, a full backpack, guns with their ammo) left on the ground, a little apart. */
export function dropThings(w: World, x: number, y: number, things: readonly Thing[], life = RULES.itemPickupLife): number[] {
  const ids: number[] = [];
  // A gun's fitted parts fall beside it, each a pickup of its own (bought if the gun was).
  const all = things.flatMap((t): Thing[] => (isGun(t) && t.h.parts?.length
    ? [t, ...t.h.parts.map((i) => ({ u: 0, i, n: 1, ...(t.h.bought ? { bought: true as const } : {}) }))] : [t]));
  all.forEach((t, k) => {
    const a = k * 2.4, r = k ? 0.5 + 0.15 * k : 0;
    let px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
    // Keep loose attachments on the dry drop point if their scatter lands in water.
    if (w.map.isWater(px, py)) {
      if (!k || w.map.isWater(x, y)) return;
      px = x; py = y;
    }
    const id = w.id();
    // What was bought stays bought, whoever picks it up (as a thing handed over does: items/trade.ts).
    const bought = isBought(t) ? { bought: true as const } : {};
    if (isGun(t)) w.pickups.set(id, { id, kind: 'pickup', type: PK.weapon, x: px, y: py, value: t.h.ammo + t.h.clip, exactAmmo: true, weapon: t.h.w, life, ...bought });
    else {
      const inside = t.grids?.some((g) => g.at.length) ? { inside: t.grids.map(saveGrid) } : {};
      w.pickups.set(id, { id, kind: 'pickup', type: PK.item, x: px, y: py, value: t.n, weapon: t.i, life, ...(t.catchId ? {catchId:t.catchId,catchLb:t.catchLb} : {}), ...(t.vin ? { vin: t.vin } : {}), ...bought, ...inside });
    }
    ids.push(id);
  });
  return ids;
}
