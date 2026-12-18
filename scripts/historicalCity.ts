import { SERVICES, ZONES } from '../src/shared/packs';
import { generateCity } from '../src/shared/world/city';

/** Compare the two versions at the time of the addition. Clover Bend came later
 * and requires county services absent from both historical maps. Harbor infill,
 * compact kiosk interiors, garage courts and the Swiftbox floor also came later and append new indexes. */
export function historicalCity(seed: number, index: number) {
  const villages = ZONES.flatMap(z => z.wild?.village ? [{ wild: z.wild, village: z.wild.village }] : []);
  const removed = SERVICES.splice(index);
  try {
    for (const { wild } of villages) delete wild.village;
    const before = generateCity(seed, { harbourInfill: false, compactKiosks: false, garageBlock: false, swiftboxFloor: false, annexes: false }) as unknown as Record<string, unknown>;
    SERVICES.push(removed[0]);
    return { before, withIt: generateCity(seed, { harbourInfill: false, compactKiosks: false, garageBlock: false, swiftboxFloor: false, annexes: false }), spec: removed[0] };
  } finally {
    SERVICES.splice(index, SERVICES.length - index, ...removed);
    for (const { wild, village } of villages) wild.village = village;
  }
}
