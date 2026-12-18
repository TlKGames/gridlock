// What a plain building is used for, worked out from the city alone so the server's census (who
// lives and works where) and both sides' interiors (world/genericInteriors.ts) agree: a house is a
// home, a warehouse or hangar a workshop, and a block holds flats or offices.
import { SERVICES, ZONES } from '../packs';
import type { Building, Lot } from './cityTypes';
import type { GenericLayout } from './genericInteriors';

/** The share of plain blocks that are flats. */
const FLATS = 0.45;

const hash = (seed: number, n: number) => {
  let h = Math.imul(seed ^ Math.imul(n, 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 13;
  return ((Math.imul(h, 0xc2b2ae35) ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Whether a plain block (no service, no property of its own) holds flats rather than offices. */
export const flatsIn = (seed: number, lot: number): boolean => hash(seed, lot) < FLATS;

/** The generated ground floor for a plain building, or undefined for one that has its own place
 *  (unless the place keeps a plain one until it has its own: ServiceSpec.plainInside). */
export function plainLayout(seed: number, lot: Lot, b: Building): GenericLayout | undefined {
  // A generated building (a farm's: world/farms.ts) says what it is inside.
  if (b.use) return b.use === 'none' ? undefined : b.use;
  if (lot.service !== undefined) return SERVICES[lot.service]?.plainInside;
  if (lot.property !== undefined) return undefined;
  if (lot.premises !== undefined) {
    const form = ZONES[lot.zone].premises?.[lot.premises]?.form;
    if (form === 'office') return 'office';
    if (form === 'shack') return 'seafood';
    return 'workshop';
  }
  if(b.occupancy)return b.occupancy;
  if (b.kind === 'house') return 'home';
  if (b.kind === 'warehouse' || b.kind === 'hangar') return 'workshop';
  if (b.kind === 'tower') return 'office';
  return flatsIn(seed, lot.id) ? 'flats' : 'office';
}
