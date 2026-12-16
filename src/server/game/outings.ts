// Outings: what people do with their time off besides their one habit (habits.ts). An errand at a
// shop (packs `outing: 'errand'`: the corner store, the bank, the gas station) and something for
// themselves (`outing: 'leisure'`: the diner, a bar or club, the casino; or a park, or the beach
// when the park's by the sea). Each at an hour clear of their shifts and the trips to them, while
// the place is open, the same every day. Staff go too, on their days' free hours.
import { PROPERTIES, SERVICES } from '../../shared/packs';
import type { Outing as OutingKind } from '../../shared/packs/types';
import { counterClosed, type ShopHours } from '../../shared/shopHours';
import { type City, OPEN_AIR } from '../../shared/world/cityTypes';
import type { Census, Resident } from './census';
import { outAlone } from './census';
import { leisurePlan } from './residentHealth';
import { homeless } from './campCensus';

export interface Outing { lot: number; at: number; stay: number }

/** How far from home they'll go (m), and how many places of each kind they choose between. */
const REACH = 700, CHOICE = 4;
/** How far they'll come to sit on a town square (world/squares.ts). */
const SQUARE_REACH = 1500;
/** Hours an errand can start; an evening out; a day in the park or on the sand. */
const ERRAND_HOURS = [9, 11, 13, 15, 17, 19];
const EVENING_HOURS = [12, 18, 19, 20, 21];
const OUTDOOR_HOURS = [10, 12, 14, 16];
/** How long each lasts (game minutes). */
const ERRAND_STAY = 40, EVENING_STAY = 100, OUTDOOR_STAY = 120;
/** The shares who run an errand, and who go out, on a day. */
const ERRANDS = 0.75, LEISURE = 0.7;

interface Spot { lot: number; x: number; y: number; hours?: ShopHours; outdoor: boolean }

const hash = (n: number) => { let h = Math.imul(n ^ 0x7f4a7c15, 0x9e3779b1); h ^= h >>> 15; return (Math.imul(h, 0x85ebca77) ^ (h >>> 13)) >>> 0; };
const centre = (city: City, lot: number) => { const r = city.lots[lot].rect; return { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 }; };

// Services, properties and parks are fixed once the city is built. A family
// moving in should not have to walk the entire city to find its outings.
const choices = new WeakMap<City, Map<string, Spot[]>>();
const byCity = new WeakMap<City, Record<OutingKind, Spot[]>>();
/** Every place people go in their free time, by what for. */
function spots(city: City): Record<OutingKind, Spot[]> {
  const existing = byCity.get(city);
  if (existing) return existing;
  const out: Record<OutingKind, Spot[]> = { errand: [], leisure: [] };
  for (const s of city.services) {
    const spec = SERVICES[s.spec];
    if (spec?.outing) out[spec.outing].push({ lot: s.lot, x: s.x, y: s.y, hours: spec.counterHours, outdoor: false });
  }
  for (const p of city.properties) {
    const spec = PROPERTIES[p.spec];
    if (spec?.outing) out[spec.outing].push({ lot: p.lot, x: p.x, y: p.y, hours: spec.counterHours, outdoor: false });
  }
  for (const lot of city.lots) if (OPEN_AIR.includes(lot.use) && !lot.building) out.leisure.push({ lot: lot.id, ...centre(city, lot.id), outdoor: true });
  byCity.set(city, out);
  return out;
}

/** Whether `stay` minutes from `at` miss their shifts and the trips either side, and their other plans. */
function free(r: Resident, at: number, stay: number, taken: { at: number; stay: number }[]): boolean {
  const within = (a: number, from: number, span: number) => ((a - from) % 1440 + 1440) % 1440 < span;
  const clash = (from: number, span: number) => within(at, from, span) || within(at + stay - 1, from, span) || within(from, at, stay);
  for (const job of [r.job, r.side]) {
    if (!job) continue;
    const lead = (job.travelMinutes ?? 0) + 30;
    if (clash(job.start - lead, job.duration + 2 * lead)) return false;
  }
  return !taken.some((t) => clash(t.at - 20, t.stay + 40));
}

const open = (s: Spot, at: number, stay: number) => !counterClosed(s.hours, at) && !counterClosed(s.hours, (at + stay - 1) % 1440);

/** Plans the outings of everyone who has none yet (or `null`: they keep to themselves). */
export function setOutings(city: City, census: Census, people = census.residents): void {
  const all = spots(city);
  if (!all.errand.length && !all.leisure.length) return;
  let near = choices.get(city);
  if (!near) choices.set(city, near = new Map<string, Spot[]>());
  for (const r of people) {
    if (r.outings !== undefined) continue;
    if (!outAlone(r) || homeless(r)) { r.outings = null; continue; }
    const home = census.households[r.household - 1].lot, h = hash(r.id);
    const plans: Outing[] = [];
    const taken = r.haunt ? [{ at: r.haunt.at, stay: 60 }] : [];
    (['errand', 'leisure'] as const).forEach((kind, k) => {
      if (((h >>> (k * 8)) % 1000) / 1000 >= (kind === 'errand' ? ERRANDS : LEISURE)) return;
      const key = kind + home;
      let options = near.get(key);
      if (!options) {
        const c = centre(city, home);
        // The nearest few places indoors, and the nearest parks (a day out in the open is as likely).
        const nearest = (outdoor: boolean, n: number) => all[kind].filter((s) => s.outdoor === outdoor)
          .map((s) => ({ s, d: Math.hypot(s.x - c.x, s.y - c.y) })).filter((o) => o.d < REACH && o.s.lot !== home)
          .sort((a, b) => a.d - b.d).slice(0, n).map((o) => o.s);
        options = [...nearest(false, CHOICE), ...nearest(true, 2)];
        // A town square draws from further off than a park: the nearest, if it isn't already there.
        const square = all.leisure.filter((s) => s.outdoor && city.lots[s.lot].square !== undefined && s.lot !== home)
          .map((s) => ({ s, d: Math.hypot(s.x - c.x, s.y - c.y) })).filter((o) => o.d < SQUARE_REACH).sort((a, b) => a.d - b.d)[0]?.s;
        if (kind === 'leisure' && square && !options.includes(square)) options.push(square);
        near.set(key, options);
      }
      if (!options.length) return;
      // Choose from a private subset. Never narrow the shared neighborhood cache.
      const plan = kind === 'leisure' && r.conditions ? leisurePlan(r) : undefined;
      if (plan?.quiet) {
        const parks = options.filter(o => o.outdoor);
        if (parks.length) options = parks;
      }
      if (plan?.familiar) options = options.slice(0, 1);
      const spot = options[(h >>> (k * 5 + 3)) % options.length];
      const [hours, normal] = kind === 'errand' ? [ERRAND_HOURS, ERRAND_STAY] : spot.outdoor ? [OUTDOOR_HOURS, OUTDOOR_STAY] : [EVENING_HOURS, EVENING_STAY];
      const stay = normal - (plan?.reduction ?? 0);
      const fits = hours.map((x) => x * 60).filter((at) => open(spot, at, stay) && free(r, at, stay, [...taken, ...plans]));
      if (!fits.length) return;
      plans.push({ lot: spot.lot, at: fits[(h >>> (k * 7 + 1)) % fits.length], stay });
    });
    r.outings = plans.length ? plans : null;
  }
}

/** Where an outing has them at `minutes`, if anywhere. */
export const outingAt = (r: Resident, minutes: number): number | undefined =>
  r.outings?.find((o) => ((minutes - o.at) % 1440 + 1440) % 1440 < o.stay)?.lot;
