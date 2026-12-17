// Bayhaven's yard hedges (shared/world/hedges.ts): clipped privet, dense enough that you push through
// on foot at a crawl, while a moving car can push through with a moderate speed loss.
import type { HedgeSpec } from '../../shared/packs/types';

export const HEDGE: HedgeSpec = {
  footPace: 0.25,
  drag: 0.8, dragSpeed: 6,
  breakSpeed: 8.5, keep: 0.78,
  refMass: 1400, light: 1.8, heavy: 0.3,
  wearPerMeter: 0.16,
  carDamage: 8,
  regrowDays: 3,
};
