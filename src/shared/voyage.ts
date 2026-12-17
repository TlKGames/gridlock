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
  if (minute < DEPART) return (aboard ? 'Aboard' : 'Bayhaven Loop') + ' · Departs ' + formatGameTime(hour + DEPART);
  if (aboard) return 'Bayhaven Loop · Returns ' + formatGameTime(hour + RETURN);
  return 'Bayhaven Loop · Boarding at ' + formatGameTime(hour + 60);
}

/** Tangent to the pier at both ends. Ease into and out of the berth. */
export function cruise(pier: Pier, minutes: number, rate: number) {
  const t = Math.max(0, Math.min(1, (minutes % 60 - DEPART) / (RETURN - DEPART)));
  const a = 2 * Math.PI * (t - Math.sin(2 * Math.PI * t) / (2 * Math.PI));
  const speed = 2 * Math.PI * rate * (1 - Math.cos(2 * Math.PI * t)) / (RETURN - DEPART);
  const dx = 24 * Math.cos(a), dy = -25 * Math.sin(a);
  return { x: pier.x + 24 * Math.sin(a), y: pier.y - 5.2 - 25 * (1 - Math.cos(a)),
    vx: speed * dx, vy: speed * dy, angle: Math.atan2(dy, dx) };
}

// Odd hours are passenger sailings. Even hours carry three numbered freight bays.
export const freight = (call: number) => call % 2 === 0;
export const vessel = (call: number) => freight(call) ? 'Breakwater Freight' : 'Bayhaven Star';
export const jobs = (call: number) => freight(call)
  ? ['Bay A', 'Bay B', 'Bay C'] : ['Cabin steward', 'Café attendant'];
export const wages = (call: number, slot: number) => freight(call) ? 140 : slot === 0 ? 90 : 105;
export const containerKg = [950, 1200, 1050];
export const yards = ['Cold store', 'Hardware', 'Textiles'];
export function cargo(call: number, slot: number) {
  const yard = (Math.floor(call / 2) + slot) % 3;
  return { tag: 'BH-' + (call * 3 + slot + 1), yard, kg: containerKg[slot],
    goods: ['Chilled fruit', 'Machine parts', 'Cotton rolls'][yard] };
}

export interface Shift { call: number; slot: number; step: number; returned: boolean }
export interface ShipView {
  aboard: boolean;
  call: number;
  seats: number;
  taken: number[];
  shift?: Shift;
}
export type CrewCommand = { t: 'ship'; call: number } & (
  { op: 'sign'; slot: number } | { op: 'work'; step: number; choice: number }
);

/** Orders and bills of lading are stable across a reconnect. The server checks every answer. */
export function duty(s: Shift) {
  const { call, slot, step } = s;
  const box = cargo(call, slot);
  if (freight(call)) {
    if (!step) return { title: 'Verify seal ' + box.tag, options: jobs(call).map((_, i) => cargo(call, i).tag), answer: slot };
    return { title: 'Unload ' + box.goods.toLowerCase() + ' at the correct depot', options: yards, answer: box.yard };
  }
  const answer = (call + slot + step) % 3;
  const options = slot === 0 ? ['Towels', 'Blanket', 'Pillow'] : ['Tea', 'Coffee', 'Lemonade'];
  const request = slot === 0 ? ['Fresh towels, please', 'It’s cold in here', 'An extra pillow, please']
    : ['Hot tea, please', 'Black coffee, please', 'Cold lemonade, please'];
  return { title: (slot === 0 ? 'Cabin ' : 'Table ') + (step + 1) + ' · “' + request[answer] + '”', options, answer };
}
