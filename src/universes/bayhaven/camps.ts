// Bayhaven's homeless camps: in the alley under the L, in some of its stretches between cross
// streets (ZoneSpec.camps: more of them in the rough parts of town). Their people are census
// residents of no fixed address (professions.ts 'homeless').
import type { CampPropSpec, CampSpec } from '../../shared/packs/types';

// Their things (art/camp.py, in park.glb): sizes as modeled, front to back by across.
const PROPS: CampPropSpec[] = [
  { id: 'camp_tent_dome', igloo: 'camp_igloo_dome', role: 'shelter', depth: 2.1, width: 1.5, height: 1.1, solid: true, weight: 3 },
  { id: 'camp_tent_ridge', igloo: 'camp_igloo_ridge', role: 'shelter', depth: 2.3, width: 1.6, height: 1.2, solid: true, weight: 2 },
  { id: 'camp_tarp_cart', role: 'shelter', depth: 2.6, width: 2.0, height: 1.5, solid: true, weight: 2 },
  { id: 'camp_cardboard', role: 'shelter', depth: 2.0, width: 1.1, height: 0.9, solid: true, weight: 2 },
  { id: 'camp_pallet', role: 'shelter', depth: 2.4, width: 1.6, height: 1.4, solid: true, weight: 1 },
  { id: 'camp_mattress', role: 'shelter', depth: 1.9, width: 1.0, height: 0.25, weight: 2, bed: true },
  // Gear and bedding between the shelters, `chance` how often each is the one picked.
  { id: 'camp_cart', role: 'gear', depth: 0.95, width: 0.55, height: 1.1, solid: true, chance: 0.3 },
  { id: 'camp_bags', role: 'gear', depth: 1.2, width: 0.9, height: 0.6, solid: true, chance: 0.35 },
  { id: 'camp_crates', role: 'gear', depth: 0.8, width: 0.4, height: 0.35, solid: true, chance: 0.25 },
  { id: 'camp_mattress', role: 'gear', depth: 1.9, width: 1.0, height: 0.25, chance: 0.15 },
  { id: 'camp_bottles', role: 'litter', depth: 0.6, width: 0.5, height: 0.3, chance: 0.35 },
  { id: 'camp_barrel', role: 'fire', depth: 0.6, width: 0.6, height: 0.9, solid: true, flame: 0.9 },
];

export const CAMPS: CampSpec[] = [
  { name: 'Camp under the L', length: [22, 34], people: [5, 11], age: [24, 63], men: 0.75, stay: 0.3, back: [19, 23], out: [7, 10], props: PROPS,
    says: { bedded: 'Bedded down for the night', about: 'Hanging around the camp', leaving: 'Heading out for the day',
      returning: 'Heading back to the camp', movedIn: 'lost their home and moved into a camp under the L' } },
];
