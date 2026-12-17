import { formatGameTime } from './gameTime';
import { LAND0, type City } from './world/cityTypes';
import { inHarbour } from './world/harbour';
import { marinaSites } from './world/marinas';
import { DOCK_DEPTH, moorings } from './world/moorings';

export type Pier = { x: number; y: number };
export type Passage = { t: 'voyage'; op: 'board' | 'cancel'; id: number };
export const DEPART = 15, RETURN = 55;
const ports = new WeakMap<City, Pier | undefined>();

/** Reserve one ordinary landing, clear of launch ramps and the fishing harbor. */
export function port(city: City) {
  if (!ports.has(city)) {
    const sites = marinaSites(city);
    const m = moorings(city).find(p => !p.berth && p.ny === -1 && p.y < LAND0 &&
      !inHarbour(city, 'n', p.x, 90) && !sites.some(s => Math.hypot(s.x-p.x, s.y-p.y) < 85));
    ports.set(city, m && { x: m.x, y: m.y - DOCK_DEPTH / 2 });
  }
  return ports.get(city);
}

export function callId(day: number, minutes: number) { return day * 24 + Math.floor(minutes / 60); }
export function voyagePrompt(minutes: number, aboard: boolean) {
  const minute = minutes % 60, hour = minutes - minute;
  if (minute < DEPART) return (aboard ? 'Cancel boarding' : 'Board Bayhaven Loop') + ' · Departs ' + formatGameTime(hour + DEPART);
  if (aboard) return 'Bayhaven Loop · Returns ' + formatGameTime(hour + RETURN);
  return 'Bayhaven Loop · Boarding at ' + formatGameTime(hour + 60);
}

/** Tangent to the pier at both ends. Ease into and out of the berth. */
export function cruise(pier: Pier, minutes: number, rate: number) {
  const t = Math.max(0, Math.min(1, (minutes % 60 - DEPART) / (RETURN - DEPART)));
  const a = 2 * Math.PI * (t - Math.sin(2 * Math.PI * t) / (2 * Math.PI));
  const speed = 2 * Math.PI * rate * (1 - Math.cos(2 * Math.PI * t)) / (RETURN - DEPART);
  const dx = 24 * Math.cos(a), dy = -25 * Math.sin(a);
  return { x: pier.x + 24 * Math.sin(a), y: pier.y - 4 - 25 * (1 - Math.cos(a)),
    vx: speed * dx, vy: speed * dy, angle: Math.atan2(dy, dx) };
}
