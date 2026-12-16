// Room-local aircraft titles live in the vehicle registry, separate from the
// character's portable list of car models. Each hangar can house several VINs.
import { flightDesk } from '../../shared/sim/trainer';
import type { Airport } from '../../shared/world/airportLots';
import type { City } from '../../shared/world/cityTypes';
import type { Registration } from './vehicleRegistry';

interface Hangar { key: string; name: string; ap: Airport; x: number; y: number }
const cache = new WeakMap<City, Hangar[]>();
export function hangars(city: City): Hangar[] {
  const known = cache.get(city);
  if (known) return known;
  const all: Hangar[] = [];
  for (const ap of city.airports ?? []) {
    if (!flightDesk(city,ap) || !ap.stands.length) continue;
    let n = 0;
    for (const b of city.buildings) {
      if (b.kind !== 'hangar') continue;
      const r = b.rect, s = ap.site;
      if (r.x0<s.x0 || r.x1>s.x1 || r.y0<s.y0 || r.y1>s.y1 ||
          Math.min(r.x1-r.x0,r.y1-r.y0)<11 || b.h<3) continue;
      const x = (r.x0+r.x1)/2, y = (r.y0+r.y1)/2;
      all.push({key: x+','+y, name: 'Hangar '+(++n), ap, x, y});
    }
  }
  cache.set(city,all);
  return all;
}

export function assignHangar(r: Registration, h: Hangar, recover: boolean) {
  r.hangar = {key:h.key, recover};
  r.at = {x:h.x,y:h.y};
  r.parked = {...r.at};
  r.stored = true;
  delete r.holder;
}

// A restored room has no active runway reservation or pilot. Never stream
// the last in-flight coordinates as a parked vehicle.
export function restorePlane(city: City, r: Registration) {
  const places = hangars(city);
  const h = places.find(p=>p.key===r.hangar?.key);
  const fallback = h ?? places[0];
  if (fallback) assignHangar(r,fallback,!h || !r.stored || !!r.hangar?.recover);
  else {
    r.hangar = {key:'',recover:true};
    r.stored = true;
    delete r.holder;
  }
}
