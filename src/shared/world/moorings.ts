import { riverDistance,offset,linkAt } from './watershed';
// Where boats lie moored: along both banks of the river, clear of the bridges, and here and there
// round the coast. Each mooring is a point on the bank and the way out into the water (a unit
// vector); the boat lies alongside it, parallel to the bank. Worked out from the city alone, so it
// is the same every time; the server keeps the ones a pedestrian can actually step down from.
import { waterfront } from './waterfront';
import type { Rect } from '../math';
import { VEHICLES } from '../packs';
import { type City, LAND0, LAND_X1, LAND_Y1 } from './cityTypes';
import type { Shore } from './beaches';
import { inHarbour, PIER_L, WHARF_D } from './harbour';

/** `berth`: a harbor's, alongside its own deck (world/harbour.ts), no landing laid for it. */
export interface Mooring { x: number; y: number; nx: number; ny: number; angle: number; berth?: boolean }

/** Meters between moorings along the river, and round the coast. */
const RIVER_STEP = 170;
/** Round the coast: the first mooring this far along each shore from the land's corner, then
 *  every COAST_STEP m (world/beaches.ts lays its sand between them). */
export const COAST_FIRST = 150, COAST_STEP = 380;
/** Moorings keep this far from a bridge (m). */
const BRIDGE_CLEAR = 18;

export function moorings(city: City): Mooring[] {
  const out: Mooring[] = [];
  if (!VEHICLES.some(v => v.roles.includes('moored'))) return out;
  const { lo, hiX, hiY, river } = waterfront(city);
  const valley=city.geography?.valley;
  if(valley)for(let i=48;i<475;i+=42){
    const p=valley.channel[i],side=i%4===0?1:-1;
    const q=offset(p,side*(p.radius-1));
    if(linkAt(city,q.x,q.y,8))continue;
    out.push({...q,nx:-p.nx*side,ny:-p.ny*side,angle:Math.atan2(-p.nx,p.ny),berth:true});
  }
  if (river) {
    const north = river.y0, south = river.y1;
    // The river: alternate banks, skipping anywhere near a bridge.
    let k = 0;
    for (let x = LAND0 + 60; x < LAND_X1 - 60; x += RIVER_STEP, k++) {
      if (city.railway?.axis === 'v' && Math.abs(x - city.railway.pos) < BRIDGE_CLEAR) continue;
      if (city.bridges.some((b) => x > b.x0 - BRIDGE_CLEAR && x < b.x1 + BRIDGE_CLEAR)) continue;
      out.push(k % 2 ? { x, y: south, nx: 0, ny: -1, angle: Math.PI } : { x, y: north, nx: 0, ny: 1, angle: 0 });
    }
  }
  // The coast: the island's four shores (a landlocked map has none), but for a harbor's stretch.
  const coast = (shore: Shore, m: Mooring) => { if (riverDistance(city,m.x,m.y)<-34 && (!city.geography?.edges || city.geography.edges['nesw'.indexOf(shore)]==='ocean') && !inHarbour(city, shore, shore === 'n' || shore === 's' ? m.x : m.y, HARBOUR_CLEAR)) out.push(m); };
  // (The north and south shores run the map's width, the west and east ones its height.)
  if (city.edge === 'sea') for (let t = LAND0 + COAST_FIRST; t < Math.max(LAND_X1, LAND_Y1) - COAST_FIRST; t += COAST_STEP) {
    if (t < LAND_X1 - COAST_FIRST) {
      coast('n', { x: t, y: lo, nx: 0, ny: -1, angle: 0 });
      coast('s', { x: t, y: hiY, nx: 0, ny: 1, angle: Math.PI });
    }
    if (t >= LAND_Y1 - COAST_FIRST || (river && t > river.y0 - BRIDGE_CLEAR && t < river.y1 + BRIDGE_CLEAR)) continue;
    coast('w', { x: lo, y: t, nx: -1, ny: 0, angle: Math.PI / 2 });
    coast('e', { x: hiX, y: t, nx: 1, ny: 0, angle: -Math.PI / 2 });
  }
  out.push(...harbourBerths(city));
  return out;
}

/** A coast mooring keeps this far from a harbor (m). */
const HARBOUR_CLEAR = 30;

/** A harbor's berths: alongside each pier, bow out to sea, and along the wharf's face between every
 *  other pair of piers. The mooring point lies DOCK_DEPTH in from the deck's edge, so the boat ties up
 *  to the deck itself (`berth`: no landing of its own). */
function harbourBerths(city: City): Mooring[] {
  const out: Mooring[] = [];
  for (const h of city.harbours ?? []) {
    const across = h.shore === 'n' || h.shore === 's', sea = h.shore === 'n' || h.shore === 'w' ? -1 : 1;
    const bow = across ? (sea > 0 ? Math.PI / 2 : -Math.PI / 2) : (sea > 0 ? 0 : Math.PI);
    const at = (t: number, d: number) => across ? { x: t, y: h.quay + sea * d } : { x: h.quay + sea * d, y: t };
    h.piers.forEach((p, k) => {
      const t0 = across ? p.x0 : p.y0, t1 = across ? p.x1 : p.y1, d = WHARF_D + PIER_L / 2;
      for (const [edge, s] of [[t0, -1], [t1, 1]] as const) {
        const q = at(edge - s * DOCK_DEPTH, d);
        out.push({ ...q, nx: across ? s : 0, ny: across ? 0 : s, angle: bow, berth: true });
      }
      const next = h.piers[k + 1];
      if (!next || k % 2) return;
      const mid = ((across ? next.x0 : next.y0) + t1) / 2, q = at(mid, WHARF_D - DOCK_DEPTH);
      out.push({ ...q, nx: across ? 0 : sea, ny: across ? sea : 0, angle: across ? 0 : Math.PI / 2, berth: true });
    });
  }
  return out;
}

/** A timber landing alongside the quay. The boat ties up to its outer face. */
export const DOCK_DEPTH = 2.4;
export function dockRect(m: Mooring): Rect {
  const x = m.x + m.nx * DOCK_DEPTH / 2, y = m.y + m.ny * DOCK_DEPTH / 2;
  const hx = m.nx ? DOCK_DEPTH / 2 : 5, hy = m.ny ? DOCK_DEPTH / 2 : 5;
  return { x0: x - hx, y0: y - hy, x1: x + hx, y1: y + hy };
}
