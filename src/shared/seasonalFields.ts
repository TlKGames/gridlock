import { plots } from './cultivation';
import type { City } from './world/cityTypes';
import type { Farm } from './world/farms';

export const CROPS = ['corn', 'wheat', 'sunflower'] as const;
export const HARVEST = .89;
export const SOWING = .19;
export type FieldPose = [x: number, y: number, angle: number];

/** Worked strips always grow wheat, regardless of the decorative rotation. */
export function fieldCrop(farm: Farm, index: number, worked: boolean) {
  return worked ? 'wheat' : CROPS[(farm.lot * 5 + index) % CROPS.length];
}

export function cornField(city: City) {
  const worked = new Set(plots(city).map(p => p.field));
  const choices = [];
  for (const farm of city.farms ?? []) {
    for (const [i, field] of farm.fields.entries()) {
      if (fieldCrop(farm, i, worked.has(field)) !== 'corn') continue;
      const r = field.rect;
      if (r.x1 - r.x0 >= 12 && r.y1 - r.y0 >= 12) choices.push(field);
    }
  }
  return choices.length ? choices[(city.seed >>> 0) % choices.length] : undefined;
}
