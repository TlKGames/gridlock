// Ground floors for plain buildings (PLAN M4), so every building on a street can be walked into: a
// house is a home (a front room, a kitchen and a bedroom behind), an apartment building a lobby with a
// corridor and two apartments, an office block a reception and rows of desks, a warehouse or hangar a
// workshop. Laid out in the walk-in frame (world/interiors.ts: `a` across the frontage, `d` in from
// the front wall) and kept clear of the way in and the gaps between rooms.
import type { PropKind, Spot } from './interiors';
import { furnishSite, SITE_LAYOUTS, type SiteLayout } from './siteInteriors';

export type GenericLayout = 'home' | 'flats' | 'office' | 'workshop' | 'stalls' | 'seafood' | SiteLayout;
export const GENERIC = new Set<string>(['home', 'flats', 'office', 'workshop', 'stalls', 'seafood', ...SITE_LAYOUTS]);

/** What the shell hands the furnisher: the room's inside faces, the door, and how to place things. */
export interface Kit {
  trailer?: boolean;
  clearBay?: boolean;
  planned?:boolean;
  spacious?:boolean;
  W: number; rearA?: number; doorA: number; ia0: number; ia1: number; iD: number;
  /** A partition (room height, or `wh`). */
  wall(a0: number, a1: number, d0: number, d1: number, wh?: number): void;
  /** `more.on`: drawn standing this high (an upper tier's bars), not on the floor; `more.color` its own. */
  prop(kind: PropKind, a0: number, a1: number, d0: number, d1: number, h: number, more?: PropMore): void;
  at(a: number, d: number, face: number): Spot;
  /** Facing into the building, and toward the street. */
  inward: number; front: number;
}

const T = 0.3, GAP = 1.3;

export interface PropMore { on?: number; color?: string }
export type Place = (kind: PropKind, a0: number, a1: number, d0: number, d1: number, h: number, more?: PropMore) => void;

/** A dining chair at each end of a table running a0..a1 across, its middle at depth d: the seat 45 cm
 *  high, pulled in to the table's edge so knees go under it. */
function chairsAtEnds(prop: Place, a0: number, a1: number, d: number): void {
  prop('seat', a0 - 0.45, a0, d - 0.225, d + 0.225, 0.45);
  prop('seat', a1, a1 + 0.45, d - 0.225, d + 0.225, 0.45);
}

export function furnish(layout: GenericLayout, k: Kit): { counter: Spot; clerk: Spot; wallH?: number } {
  const clear: [number, number, number, number][] = [[k.doorA - 1, k.doorA + 1, 0, 2.2]];
  const free = (a0: number, a1: number, d0: number, d1: number) => clear.every(([x0, x1, y0, y1]) => a1 <= x0 || a0 >= x1 || d1 <= y0 || d0 >= y1);
  const prop: Place = (kind, a0, a1, d0, d1, h, more) => {
    if (a0 >= k.ia0 - 0.01 && a1 <= k.ia1 + 0.01 && d0 >= T - 0.01 && d1 <= k.iD + 0.01 && (more?.on || free(a0, a1, d0, d1))) k.prop(kind, a0, a1, d0, d1, h, more);
  };
  /** A wall across the room at depth d with doorways at `gaps` (centers across). */
  const across = (d: number, gaps: number[], width = GAP) => {
    let a = k.ia0;
    for (const g of [...gaps].sort((x, y) => x - y)) {
      k.wall(a, g - width / 2, d - T / 2, d + T / 2);
      clear.push([g - 1, g + 1, d - 1.2, d + 1.2]);
      a = g + width / 2;
    }
    k.wall(a, k.ia1, d - T / 2, d + T / 2);
  };
  /** A wall front to back at `a`, from d0 to d1, with a doorway at `gap` (or none). */
  const along = (a: number, d0: number, d1: number, gap?: number) => {
    if (gap === undefined) { k.wall(a - T / 2, a + T / 2, d0, d1); return; }
    k.wall(a - T / 2, a + T / 2, d0, gap - GAP / 2);
    k.wall(a - T / 2, a + T / 2, gap + GAP / 2, d1);
    clear.push([a - 1.2, a + 1.2, gap - 1, gap + 1]);
  };
  const mid = (k.ia0 + k.ia1) / 2, inside = k.at(Math.max(k.ia0 + 1, Math.min(k.ia1 - 1, k.doorA)), 1.4, k.inward);
  if (SITE_LAYOUTS.includes(layout as SiteLayout)) return furnishSite(layout as SiteLayout, k, { prop, free, clear, across, along, inside });
  const doorLeft = k.doorA < mid;
  const wide = k.ia1 - k.ia0;

  if (layout === 'seafood') {
    // Service counter with a preparation bench behind it and room to walk around both ends.
    prop('counter', mid - 2, mid + 2, 3, 3.7, 1.05);
    prop('workbench', mid - 2, mid + 2, k.iD - 0.7, k.iD, 0.9);
    return { counter: k.at(mid, 2.2, k.inward), clerk: k.at(mid, 4.5, k.front) };
  }

  if (layout === 'home' && k.trailer && k.iD >= 10 && wide >= 5) {
    // A single-wide has a lounge, a galley and a private bedroom. Keep a
    // continuous aisle down the middle between the end door and the bed.
    const split = k.iD - 3.65, left = k.ia0+.06, right = k.ia1-.06;
    across(split,[mid],1.08);
    const galleyEnd = Math.min(split-.24, 8.25);
    const coffee = Math.min(left+1.91,mid-1.02);
    prop('couch',left,left+.88,1.05,3.35,.82);
    prop('table',left+1.13,coffee,1.5,2.83,.44);
    prop('shelf',right-.45,right,1.22,3.02,.82);
    prop('fridge',left,left+.70,4,4.82,1.9);
    prop('counter',left,left+.67,4.82,galleyEnd,.94);

    prop('table',right-1.34,right-.1,4.6,5.47,.75);
    prop('seat',right-.92,right-.46,4.13,4.59,.45);
    prop('seat',right-.92,right-.46,5.48,5.94,.45);
    if (split-galleyEnd >= 2.5) {
      const study = (galleyEnd+split)/2;
      prop('desk',right-.72,right,study-.78,study+.78,.75);

      prop('shelf',left,left+.42,study-.88,study+.88,1.22);
    }
    prop('bed',left+.21,left+1.81,k.iD-2.2,k.iD-.06,.58);
    prop('shelf',right-.48,right,split+.55,k.iD-.3,1.7);
    return { counter:inside, clerk:inside };
  }

  if (layout === 'home') {
    const split = Math.max(3.6, Math.min(k.iD - 2.8, k.iD * 0.5));
    // The way through to the back, in line with the front door, but never where the wall between
    // the kitchen and the bedroom meets it.
    const inLine = Math.max(k.ia0 + 1, Math.min(k.ia1 - 1, k.doorA)), off = GAP / 2 + T / 2 + 0.4;
    const through = k.rearA ?? (wide >= 8.5 && Math.abs(inLine - mid) < off ? mid + (inLine < mid ? -off : off) : inLine);
    // Leave the living space open to the kitchen. Only the bedroom
    // needs a full partition. Keep the garage passage clear.
    if(k.spacious && k.rearA===undefined && wide>=8.5 && k.iD-split>=2.6) {
      const a=through<mid?mid:k.ia0, b=through<mid?k.ia1:mid;
      const gap=through<mid?a+1.12:b-1.12;
      k.wall(a,gap-.61,split-T/2,split+T/2);
      k.wall(gap+.61,b,split-T/2,split+T/2);
      clear.push([gap-1,gap+1,split-1.25,split+1.25]);
    } else if (k.iD - split >= 2.6 && !k.spacious) across(split, [through]);
    // The front room: a sofa on the wall away from the door, a coffee table, the television.
    const sofa = doorLeft ? [k.ia1 - 0.9, k.ia1 - 0.05] : [k.ia0 + 0.05, k.ia0 + 0.9];
    prop('couch', sofa[0], sofa[1], 1.0, Math.min(3.2, split - 0.8), 0.8);
    const tableA = doorLeft ? sofa[0] - 1.6 : sofa[1] + 0.6;
    prop('table', tableA, tableA + 0.9, 1.4, 2.2, 0.45);
    const tv = doorLeft ? [k.ia0 + 0.05, k.ia0 + 0.5] : [k.ia1 - 0.5, k.ia1 - 0.05];
    prop('shelf', tv[0], tv[1], 1.2, 2.4, 1.0);
    if (k.iD - split < 2.6) return { counter: inside, clerk: inside };
    // Behind: the kitchen on the doorway's side, the bedroom beside it.
    const kitchenLeft = through < mid;
    if (wide >= 8.5) along(mid, split + T / 2, k.iD, k.spacious&&k.rearA===undefined?undefined:(split + k.iD) / 2);
    const [k0, k1] = wide >= 8.5 ? (kitchenLeft ? [k.ia0, mid - T] : [mid + T, k.ia1]) : [k.ia0, k.ia1];
    if(k.planned && k.rearA===undefined && k1-k0>3.3){
      // A continuous kitchen run with the prep surface between appliances.
      prop('fridge',k0+.04,k0+.83,k.iD-.74,k.iD,1.94);
      prop('counter',k0+.83,k1-.87,k.iD-.65,k.iD,.94);
      prop('stove',k1-.87,k1-.04,k.iD-.65,k.iD,.94);
      if(wide<8.5&&k.iD-split>4.3){
        const a=through<mid?k.ia1-1.61:k.ia0+.1;
        prop('bed',a,a+1.5,split+.45,split+2.5,.55);
      }
    }else prop('counter', k.rearA === undefined ? k0 + 0.05 : k.rearA + 1.1, k1 - 0.05, k.iD - 0.65, k.iD, 0.95);
    if (wide >= 8.5) {
      const [b0, b1] = kitchenLeft ? [mid + T, k.ia1] : [k.ia0, mid - T];
      const c = (b0 + b1) / 2;
      prop('bed', c - 0.75, c + 0.75, k.iD - 2.1, k.iD - 0.05, 0.55);
      const kc = k.rearA === undefined ? (k0 + k1) / 2 : k1 - 1.1;
      prop('table', kc - 0.5, kc + 0.5, split + 1.2, split + 2.0, 0.75);
      chairsAtEnds(prop, kc - 0.5, kc + 0.5, split + 1.6);
    }
    return { counter: inside, clerk: inside };
  }

  if (layout === 'flats') {
    const lobby = k.planned?Math.max(2.8,Math.min(5,k.iD-6.85)):Math.min(5,k.iD-1);
    // Mailboxes on the wall away from the door.
    const boxes = doorLeft ? [k.ia1 - 0.35, k.ia1] : [k.ia0, k.ia0 + 0.35];
    prop('shelf', boxes[0], boxes[1], 1.2, 2.8, 1.5);
    // Only the actual circulation core may draw stairs. A decorative
    // flight in this lobby led to a solid ceiling on single-floor plans.
    const corridor = k.spacious ? Math.max(3.3,Math.min(5,k.iD-5.2)) : lobby+1.8;
    // A single shared hall, with seating off the entry axis and direct
    // apartment doors. No second, empty, fully enclosed vestibule.
    if(k.spacious && wide>=7 && corridor>=3.8){
      const edge=doorLeft?k.ia0+.06:k.ia1-.66;
      prop('bench',edge,edge+.6,1.05,2.94,.48);
    }
    if (k.iD - corridor < 5 || wide < 8) {
      // Narrow lots get a studio beyond the entry instead of an empty lobby.
      if(k.planned&&k.iD>=6.8&&wide>=5.3){
        const door=Math.max(k.ia0+1,Math.min(k.ia1-1,k.doorA));
        across(lobby,[door]);
        const bed=door<mid?k.ia1-1.65:k.ia0+.15;
        const kitchen=door<mid?k.ia0+.05:k.ia1-2.25;
        prop('bed',bed,bed+1.5,k.iD-2.15,k.iD-.1,.55);
        prop('counter',kitchen,kitchen+2.2,k.iD-.65,k.iD-.05,.95);
      }
      return { counter: inside, clerk: inside };
    }
    if(!k.spacious) across(lobby, [Math.max(k.ia0 + 1, Math.min(k.ia1 - 1, k.doorA))]);
    const doors = [(k.ia0 + mid) / 2, (mid + k.ia1) / 2];
    across(corridor, doors);
    along(mid, corridor + T / 2, k.iD);
    // Two apartments behind: a bed at the back, a kitchenette, a table.
    for (const [f0, f1] of [[k.ia0, mid - T / 2], [mid + T / 2, k.ia1]]) {
      const c = (f0 + f1) / 2;
      prop('bed', f0 + 0.1, f0 + 1.6, k.iD - 2.1, k.iD - 0.05, 0.55);
      prop('counter', f1 - 0.6, f1 - 0.05, corridor + 1.4, corridor + 3.0, 0.95);
      prop('table', c - 0.4, c + 0.4, corridor + 1.6, corridor + 2.4, 0.75);
      chairsAtEnds(prop, c - 0.4, c + 0.4, corridor + 2.0);
    }
    return { counter: inside, clerk: inside };
  }

  if (layout === 'office') {
    // Reception beside the door, a bench to wait on across from it.
    const desk = doorLeft ? [k.doorA + 1.4, Math.min(k.doorA + 4.2, k.ia1 - 0.3)] : [Math.max(k.doorA - 4.2, k.ia0 + 0.3), k.doorA - 1.4];
    if (desk[1] - desk[0] > 1.5) prop('counter', desk[0], desk[1], 2.2, 2.9, 1.05);
    const bench = doorLeft ? [k.ia0 + 0.05, k.ia0 + 0.6] : [k.ia1 - 0.6, k.ia1 - 0.05];
    prop('bench', bench[0], bench[1], 1.0, 3.0, 0.5);
    // A meeting room across the back of a deep floor.
    const meeting = k.iD >= 13 ? k.iD - 4 : k.iD;
    if (meeting < k.iD) {
      across(meeting, [doorLeft ? k.ia0 + 1.2 : k.ia1 - 1.2]);
      prop('table', mid - 1.3, mid + 1.3, meeting + 1.2, meeting + 2.4, 0.75);
      // Three chairs down each long side, pulled in to its edge.
      for (const a of [mid - 0.85, mid, mid + 0.85]) {
        prop('seat', a - 0.225, a + 0.225, meeting + 0.75, meeting + 1.2, 0.45);
        prop('seat', a - 0.225, a + 0.225, meeting + 2.4, meeting + 2.85, 0.45);
      }
    }
    // Rows of desks, an aisle up from the door.
    for (let d = 4.2; d + 0.7 <= meeting - 1.2; d += 2.8) {
      for (let a = k.ia0 + 0.6; a + 1.4 <= k.ia1 - 0.4; a += k.spacious?3.15:2.6) {
        if (Math.abs(a + 0.7 - k.doorA) < 1.8) continue;
        prop('desk', a, a + 1.4, d, d + 0.7, 0.75);
        if(k.planned)prop('seat',a+.46,a+.94,d+.78,d+1.23,.45);
      }
    }
    return { counter: inside, clerk: inside };
  }

  if (layout === 'stalls') {
    // A barn (a farm's: world/farms.ts): a drive aisle from the door to the back wall, stalls down
    // both sides of it (board partitions, a rail across each front with the way in at its middle),
    // the tack racks on the back wall beyond them.
    const aisle = [k.doorA - 1.8, k.doorA + 1.8], deep = 3.4, every = 3.0;
    for (const [a0, a1] of [[Math.max(k.ia0, aisle[0] - deep), aisle[0]], [aisle[1], Math.min(k.ia1, aisle[1] + deep)]]) {
      if (a1 - a0 < 2.4) continue;
      const front = a0 === aisle[1] ? a0 : a1;
      for (let d = 1.2; d + every <= k.iD - 0.6; d += every) {
        k.wall(a0, a1, d - 0.06, d + 0.06, 1.65);
        prop('rail', Math.min(front, front + (front === a0 ? 0.1 : -0.1)), Math.max(front, front + (front === a0 ? 0.1 : -0.1)), d + 0.1, d + every / 2 - 0.5, 1.2);
      }
    }
    for (const [a0, a1] of [[k.ia0 + 0.1, aisle[0] - deep - 0.6], [aisle[1] + deep + 0.6, k.ia1 - 0.1]]) if (a1 - a0 > 1.2) prop('rack', a0, a1, k.iD - 0.6, k.iD - 0.1, 1.8);
    return { counter: inside, clerk: inside };
  }

  // A workshop: the workbench along one wall, the office desk by the door, racks down the floor.
  const benchA = doorLeft ? [k.ia1 - 0.8, k.ia1 - 0.05] : [k.ia0 + 0.05, k.ia0 + 0.8];
  prop('workbench', benchA[0], benchA[1], 2.0, Math.min(k.iD - 1, 9), 0.9);
  const office = doorLeft ? [k.ia0 + 0.4, k.ia0 + 2.4] : [k.ia1 - 2.4, k.ia1 - 0.4];
  prop('desk', office[0], office[1], 1.2, 2.0, 0.8);
  if (k.iD - 5.1 > 2) {
    for (let a = k.ia0 + 3.0; a + 1.0 <= k.ia1 - 1.8; a += 3.4) {
      if (Math.abs(a + 0.5 - k.doorA) < (k.clearBay ? wide*.34 : 2)) continue;
      if(k.planned&&k.iD>=12){
        // A transverse picking aisle links both sides to the loading lane.
        const center=(3.5+k.iD-1.6)/2;
        prop('rack',a,a+1,3.5,center-1,2.4);
        prop('rack',a,a+1,center+1,k.iD-1.6,2.4);
      }else prop('rack', a, a + 1.0, 3.5, k.iD - 1.6, 2.4);
    }
  }
  return { counter: inside, clerk: inside };
}
