// Every story of a building, walkable: what its floors are for, its core (stairs, and an elevator
// in a tall one) up through all of them, and the floors themselves (world/floors.ts) on the plates
// its facade shows (world/plates.ts). An office block's and a tower's floors are offices, an apartment
// building's apartments, a house's bedrooms, a hospital's wards; over a shop, a bar or a workshop the
// first floor is its stores and office and the floors above are apartments (offices in a tower).
import type { Building } from './cityTypes';
import { type FloorsPlan, type StoreyUse, upperFloors } from './floors';
import type { Interior } from './interiors';
import { massesFor } from './massing';
import { corePlate, localOf, type Plate, platesOf } from './plates';
import { addRoofStair, type Frame } from './roofStairs';
import type { StairPlan } from './stairs';

/** An elevator from this many stories up. */
const LIFT_STOREYS = 5;

/** What each floor above the ground is for (index f - 1). */
export function usesFor(layout: Interior['layout'] | string, kind: Building['kind'], n: number): StoreyUse[] {
  const all = (u: StoreyUse) => Array.from({ length: n }, () => u);
  switch (layout) {
    case 'tower': case 'office': return all('offices');
    case 'apartments': case 'flats': return all('flats');
    case 'home': return all('house');
    case 'hospital': return all('wards');
    default: return Array.from({ length: n }, (_, k) => (k === 0 ? 'storeroom' : kind === 'tower' || layout === 'workshop' || layout === 'warehouse' ? 'offices' : 'flats'));
  }
}

/** A building's plates and what goes on them (none: no floors above the ground). */
export function storeyPlates(b: Building, bi: number, seed: number, point: Frame['point']): Plate[] {
  return platesOf(b, massesFor(b, seed, bi), localOf(point));
}

/** Whether a building this tall gets an elevator. */
export const liftFor = (b: Building, plates: Plate[]): boolean => b.kind !== 'house' && plates.length + 1 >= LIFT_STOREYS;

/** Builds interior i's floors on `plates` round the stairwell `stairs`. */
export function buildFloors(i: Interior, b: Building, plates: Plate[], stairs: StairPlan, lift: boolean, F: Frame): void {
  // Public counters below, staff or records upstairs. Don't turn the
  // upper floors of a courthouse, precinct or clinic into apartments.
  const administrative=b.planned&&['bank','precinct','courthouse','city_hall','law_office',
    'bail_bonds','newsroom','post_office','race_office','vet','showroom','casino'].includes(i.layout);
  const plan: FloorsPlan = { plates, spacious:b.spacious, uses: usesFor(administrative?'office':i.layout, b.kind, plates.length), stairs, lift, cap: b.kind === 'house' };
  i.floors = upperFloors(plan, F.rect, F.point, F.inward + Math.PI, F.inward);
}

/** The walk-in frame turned a quarter: its front the side wall at a1 (`right`) or a0, `a` running
 *  front to back of the building. A shallow block's stairs fit running along its frontage this way. */
function turned(F: Frame, right: boolean): Frame {
  const rect = right
    ? (a0: number, a1: number, d0: number, d1: number) => F.rect(F.W - d1, F.W - d0, a0, a1)
    : (a0: number, a1: number, d0: number, d1: number) => F.rect(d0, d1, a0, a1);
  const point = right ? (a: number, d: number) => F.point(F.W - d, a) : (a: number, d: number) => F.point(d, a);
  const o = point(0, 0), p = point(0, 1);
  return { W: F.D, D: F.W, rect, point, inward: Math.atan2(p.y - o.y, p.x - o.x) };
}

/** Gives a walk-in ground floor (not a tower's or apartment block's lobby, which lays out its own
 *  core) its stories: the stairs in a back corner of the part every floor shares (or, in a block
 *  too shallow for them, against a side wall running along the front), the floors above; a
 *  building of one story, or with no room for stairs, just its stairs to the roof (if any). */
export function addStoreys(i: Interior, b: Building, bi: number, seed: number, F: Frame, doorA: number): void {
  const frames = b.obb ? [] : [{ G: F, at: doorA }, { G: turned(F, true), at: 0 }, { G: turned(F, false), at: 0 }];
  for (const { G, at } of frames) {
    const plates = storeyPlates(b, bi, seed, G.point);
    if (!plates.length) break;
    const lift = liftFor(b, plates);
    const want = (l: boolean) => addRoofStair(i, b, G, at, { n: plates.length, core: corePlate(plates), lift: l, cap: b.kind === 'house' });
    const stairs = want(lift) ?? (lift ? want(false) : null);
    if (stairs) { buildFloors(i, b, plates, stairs, lift && !!i.elevator, G); return; }
  }
  addRoofStair(i, b, F, doorA);
}
