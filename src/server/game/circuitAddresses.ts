// Closed track buildings are scenery. Keep the original census generation stream so
// existing seeds keep their families, employers and IDs. Repair before indexing.
import { SERVICES } from '../../shared/packs';
import type { City } from '../../shared/world/cityTypes';
import { FLOOR_H } from '../../shared/world/levels';
import type { Census } from './census';

export function closedCircuitLot(city: City, id: number): boolean {
  const lot = city.lots[id];
  return lot?.campus !== undefined && SERVICES[lot.campus]?.id === 'speedway' && lot.service === undefined;
}

export function relocateCircuitAddresses(city: City, c: Census): void {
  if (!tryRelocateCircuitAddresses(city, c)) throw new Error('Insufficient addresses to relocate saved speedway occupants');
}

export function tryRelocateCircuitAddresses(city: City, c: Census): boolean {
  const closed = new Set(city.lots.filter(l => closedCircuitLot(city, l.id)).map(l => l.id));
  if (!closed.size) return true;
  const displaced = c.households.filter(h => !h.gone && closed.has(h.lot));
  const obsolete = c.addresses.filter(a => closed.has(a.lot) && (a.homes || a.jobs));
  if (!obsolete.length && !displaced.length && !c.firms?.some(f => closed.has(f.lot))) return true;

  // Use unnumbered apartments on the last floor. Never reuse a vacant listing
  // (it can carry an offer), or change the unit number of a current occupant.
  const addresses = new Map(c.addresses.map(a => [a.lot, a]));
  const flats = [], offices = [];
  for (const i of city.interiors) {
    const lot = city.lots[i.place.lot], b = lot.building, a = addresses.get(lot.id);
    if (!a || !b || !i.generic || closed.has(lot.id) || lot.service !== undefined ||
        lot.property !== undefined || lot.premises !== undefined) continue;
    if (i.layout === 'office' && a.jobs) offices.push(a);
    if (i.layout !== 'flats' || !a.homes) continue;
    const floors = Math.max(1, Math.floor(b.h / FLOOR_H));
    const perFloor = Math.ceil(a.homes / floors);
    const capacity = Math.min(floors, i.floors.length + 1) * perFloor;
    if (capacity > a.homes) flats.push({ a, capacity });
  }
  // Check both markets before changing a single contract or address.
  if (flats.reduce((n, f) => n + f.capacity - f.a.homes, 0) < displaced.length ||
      (!offices.length && (obsolete.some(a => a.jobs) || c.firms?.some(f => closed.has(f.lot))))) return false;
  const moved = new Set<number>();
  let next = 0;
  for (const h of displaced) {
    while (next < flats.length && flats[next].a.homes >= flats[next].capacity) next++;
    const target = flats[next].a;
    h.lot = target.lot;
    h.unit = ++target.homes;
    moved.add(h.id);
    // Reprice market vacancies at their new location. Keep contracts, paid
    // amounts, owner listings and stash keys (which use the household ID).
    if (!h.owner && !h.tenant) { delete h.sale; delete h.let; }
  }
  const work = new Map<number, number>();
  const suites = new Map<number, number>();
  for (const f of c.firms ?? []) suites.set(f.lot, Math.max(suites.get(f.lot) ?? 0, f.suite));
  for (const id of closed) {
    const source = addresses.get(id);
    if (!source?.jobs && !c.firms?.some(f => f.lot === id)) continue;
    const target = offices[work.size % offices.length];
    work.set(id, target.lot);
    target.jobs += source?.jobs ?? 0;
    for (const f of c.firms ?? []) if (f.lot === id) {
      f.lot = target.lot;
      f.suite = (suites.get(f.lot) ?? 0) + 1;
      suites.set(f.lot, f.suite);
    }
  }
  // The building index includes scenery, with no housing or job capacity.
  for (const a of obsolete) { a.homes = 0; a.jobs = 0; }
  for (const r of c.residents) {
    if (r.deceased || r.moved) continue;
    let changed = moved.has(r.household);
    for (const job of [r.job, r.side]) if (job && work.has(job.lot)) {
      job.lot = work.get(job.lot)!;
      changed = true;
    }
    if (changed && r.job && !r.job.role) delete r.job.travelMinutes;
    if (r.occupiedLot !== undefined && closed.has(r.occupiedLot)) delete r.occupiedLot;
    if (r.walk && (changed || closed.has(r.walk.lot))) delete r.walk;
    if (r.haunt && closed.has(r.haunt.lot)) delete r.haunt;
    if (r.outings?.some(o => closed.has(o.lot))) r.outings = r.outings.filter(o => !closed.has(o.lot));
  }
  return true;
}
