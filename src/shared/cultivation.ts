import type { City } from './world/cityTypes';
import type { Field } from './world/farms';

export const COST = { plow: 30, sow: 20, treat: 15 };
export const TOOLS = { plow: 'Plow', sow: 'Seeder', treat: 'Sprayer', harvest: 'Combine' };
export type Task = keyof typeof TOOLS;
export const WAGE = 12;
export const WORK_MINUTES = 45;
export function cost(task: Task, method: 'drive' | 'hire') {
  const base = task === 'harvest' ? 0 : COST[task];
  return method === 'hire' ? base + WAGE : Math.max(0, base - 5);
}
export interface Plot {
  id: string;
  field: Field;
  lot: number;
  center: { x: number; y: number };
  buyer: { x: number; y: number };
  bushels: number;
}
export type FieldCommand = { t: 'field'; op: Task | 'sell' | 'drive' | 'hire' | 'resume' | 'toggle' | 'return' | 'load' | 'deliver';
  task?: Task; buyer?: string; price?: number; id: string; version: number };
export interface FieldView {
  id: string;
  version: number;
  mine: boolean;
  job?: { task: Task; remaining?: number; progress: number };
  machine?: { vid: number; detached: boolean; hauling: boolean };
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
      id: 'wheat-' + farm.lot + '-0', field, lot: farm.lot,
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

// Every yard has its own daily bid. The elevator pays extra for a truckload.
export function bid(plot: Plot, day: number, truck: boolean) {
  return 4 + ((plot.lot * 13 + day * (1 + plot.lot % 3)) % 5) + (truck ? 2 : 0);
}

export function pass(plot: Plot) {
  const { x0, x1, y0, y1 } = plot.field.rect;
  const alongX = x1 - x0 >= y1 - y0;
  const length = Math.min(80, Math.max(x1 - x0, y1 - y0) - 10);
  const dx = alongX ? 1 : 0, dy = 1 - dx;
  return { length, dx, dy, angle: alongX ? 0 : Math.PI / 2,
    x: plot.center.x - dx * length / 2, y: plot.center.y - dy * length / 2 };
}

export function unloading(city: City, x: number, y: number) {
  return plots(city).find(p => Math.hypot(x - p.buyer.x, y - p.buyer.y) <= 8);
}
