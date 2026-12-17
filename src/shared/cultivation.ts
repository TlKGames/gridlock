import type { City } from './world/cityTypes';
import type { Field } from './world/farms';

export const COST = { plow: 30, sow: 20, treat: 15 };
export const BUSHEL_PRICE = 5;
export interface Plot {
  id: string;
  field: Field;
  center: { x: number; y: number };
  buyer: { x: number; y: number };
  bushels: number;
}
export type FieldCommand = { t: 'field'; op: keyof typeof COST | 'harvest' | 'sell'; id: string; version: number };
export interface FieldView {
  id: string;
  version: number;
  mine: boolean;
  stage: 'idle' | 'plowed' | 'sown' | 'treated' | 'ready' | 'harvested';
  growth: number;
  minutes: number;
  bushels: number;
}

const cache = new WeakMap<City, Plot[]>();
/** Reserve the first strip beside each grain yard without changing world generation or lot IDs. */
export function plots(city: City): Plot[] {
  const known = cache.get(city);
  if (known) return known;
  const out: Plot[] = [];
  for (const farm of city.farms ?? []) {
    const bin = farm.buildings.find(b => b.id === 'grain_bin'), field = farm.fields[0];
    if (!bin || !field) continue;
    const r = field.rect, b = bin.rect;
    const area = (r.x1 - r.x0) * (r.y1 - r.y0);
    out.push({
      id: 'wheat-' + farm.lot + '-0', field,
      center: { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 },
      buyer: { x: (b.x0 + b.x1) / 2 + 4 * Math.cos(bin.angle), y: (b.y0 + b.y1) / 2 + 4 * Math.sin(bin.angle) },
      bushels: Math.max(20, Math.min(60, Math.round(area / 40))),
    });
  }
  cache.set(city, out);
  return out;
}

export function fieldAt(city: City, x: number, y: number) {
  for (const plot of plots(city)) {
    const r = plot.field.rect;
    if (Math.hypot(x - plot.buyer.x, y - plot.buyer.y) <= 2.6) return { plot, buyer: true };
    if (x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1) return { plot, buyer: false };
  }
}
