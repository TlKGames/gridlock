// Gang turf: which district belongs to which gang, who hangs out on each block, and the gang's
// colors. Shared so the server's population and the client's map and graffiti agree.
import { Rng } from '../rng';
import type { Block, City } from './cityTypes';
import { DISTRICTS, FACTIONS, PEDS, ZONES } from '../packs';

/** Weight of the gang's own members among a turf block's street population. */
const MEMBER_WEIGHT = 4.5;

// Multi-cell reserves such as the Speedway can inherit the dock district at one corner.
export const turfDistrict = (block: Block | undefined): number =>
  block && block.reserve === undefined && block.campus === undefined ? block.district : -1;

type TurfCity = Pick<City, 'seed' | 'blocks'>;
const territories = new WeakMap<TurfCity, Map<number, string>>();

/** One decision per city, shared by maps, jobs, firms and street populations. Never
 * change pack districts or consume the city's layout stream. A mixed-use authored
 * district needs its own explicit assignment rather than claiming unrelated zones. */
function assign(city: TurfCity): Map<number, string> {
  const held = new Map<number, string>(), eligible = new Set<number>(), mixed = new Set<number>();
  for (const b of city.blocks) {
    const d = DISTRICTS[turfDistrict(b)];
    if (!d) continue;
    if (d.gang) held.set(b.district, d.gang);
    else if (ZONES[b.zone]?.id === d.zone) eligible.add(b.district);
    else mixed.add(b.district);
  }
  const rng = new Rng(city.seed ^ 0x74757266);
  const open = rng.shuffle([...eligible].filter(i => !mixed.has(i)).sort((a, b) => a - b));
  const crews = FACTIONS.flatMap(f => f.gang && f.turf ? [{ id: f.id, turf: f.turf }] : []);
  for (let round = 0; crews.some(f => f.turf[round]); round++) {
    const pending = crews.filter(f => f.turf[round]);
    // Resolve everyone's first choice before considering a shared fallback.
    for (let rank = 0; pending.some(f => f.turf[round].zones[rank]); rank++) {
      for (const f of [...pending]) {
        const slot = f.turf[round], zone = slot.zones[rank];
        if (!zone) continue;
        const candidates = open.filter(i => !held.has(i) && DISTRICTS[i].zone === zone);
        const district = candidates.find(i => slot.preferred?.includes(DISTRICTS[i].name)) ?? candidates[0];
        if (district === undefined) continue;
        held.set(district, f.id);
        pending.splice(pending.indexOf(f), 1);
      }
    }
  }
  return held;
}

function territory(city: TurfCity) {
  let result = territories.get(city);
  if (!result) territories.set(city, result = assign(city));
  return result;
}

export const turfGang = (city: TurfCity, district: number): string | null => territory(city).get(district) ?? null;
export const turfOf = (city: TurfCity, gang: string): number[] =>
  [...territory(city)].filter(([, id]) => id === gang).map(([i]) => i);

/** Archetype index of a gang's street soldiers. */
export function gangMember(gang: string): number {
  return PEDS.findIndex((p) => p.faction === gang && p.behaviour === 'gang');
}

/** Who walks a block's streets: the zone's people plus, on turf, the holding gang. */
export function pedPool(city: TurfCity, zone: number, district: number): { id: string; weight: number }[] {
  const base = ZONES[zone].peds;
  const gang = turfGang(city, district);
  if (!gang) return base;
  const m = gangMember(gang);
  return m >= 0 ? [...base, { id: PEDS[m].id, weight: MEMBER_WEIGHT }] : base;
}

export const gangCarColor = (gang: string): number | undefined => FACTIONS.find((f) => f.id === gang)?.carColor;
