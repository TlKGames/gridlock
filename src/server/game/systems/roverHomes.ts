import { dist } from '../../../shared/math';
import { DISTRICTS } from '../../../shared/packs';
import { PED_RADIUS } from '../../../shared/sim/physics';
import { footDestination } from '../ai/commute';
import { roomAt } from '../ai/doors';
import type { Player } from '../entities';
import { flatPlace } from '../flats';
import type { HousingMarket } from '../housing';
import type { World } from '../world';
import { outsideRoverArea, stepOf } from './rovers';

interface Address { id: string; lot: number; label: string; valid: () => boolean }
export interface HomeStop extends Address { x: number; y: number; curb: { x: number; y: number } }

/** The same two sources as home spawning. A landlord cannot order to a tenant's door. */
function addresses(w: World, pl: Player, market?: HousingMarket): Address[] {
  const key = pl.ownerKey;
  const rows: Address[] = [];
  for (const id of pl.owned) {
    const p = w.city.properties[id];
    if (p?.verb === 'home') rows.push({ id: 'p' + id, lot: p.lot, label: p.name + ' #' + id,
      valid: () => pl.ownerKey === key && pl.owned.includes(id) });
  }
  for (const h of market?.homesOf(key) ?? []) {
    const lot = h.lot, flat = flatPlace(w.city, lot, h.unit);
    const district = (w.city.geography?.districts ?? DISTRICTS)[w.city.blocks[w.city.lots[lot].block]?.district]?.name ?? 'City';
    const label = flat ? flat.building + ' · ' + flat.apt : district + ' · House #' + lot;
    rows.push({ id: 'h' + h.id, lot, label: (h.tenant ? 'Rental · ' : '') + label,
      valid: () => pl.ownerKey === key && !h.gone && h.lot === lot && (h.tenant ? h.tenant.key === key : h.owner === key) });
  }
  return rows;
}

export function orderHomes(w: World, pl: Player, market?: HousingMarket) {
  return addresses(w, pl, market).map(({ id, label }) => ({ id, label }));
}

/** Sweep the last leg at rover width, including closed barriers. Never route inside. */
export function clearApproach(w: World, stop: HomeStop): boolean {
  const { x, y, curb } = stop;
  const n = Math.ceil(dist(x, y, curb.x, curb.y) / PED_RADIUS);
  if (!Number.isFinite(n) || n > 500) return false;
  for (let i = 0; i <= n; i++) {
    const px = x + (curb.x - x) * i / (n || 1), py = y + (curb.y - y) * i / (n || 1);
    if (w.map.isWater(px, py) || roomAt(w, px, py) || w.statics.resolveCircle({ x: px, y: py }, PED_RADIUS, 0, true)) return false;
  }
  return true;
}

export function deliveryStop(w: World, pl: Player, market: HousingMarket | undefined, id: string): HomeStop | undefined {
  const row = addresses(w, pl, market).find(a => a.id === id);
  if (!row || !row.valid()) return;
  const lot = w.city.lots[row.lot];
  if (!lot?.building || lot.front < 0 || lot.building.obb) return;
  const step = stepOf(lot);
  if (outsideRoverArea(w, step.x, step.y)) return;
  const stop = { ...row, ...step, curb: footDestination(w, row.lot).curb };
  return clearApproach(w, stop) ? stop : undefined;
}
