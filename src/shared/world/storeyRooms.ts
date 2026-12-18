// The rooms off an upper floor's corridor (world/floors.ts), furnished for what the floor is: an
// office floor's desks and meeting room, an apartment's kitchen, table, sofa and bedroom, a business's
// stores, office and staff room over the shop, a hospital's wards, a house's bedrooms. One room at a
// time, in its own frame: `x` across from the corridor wall (0) toward the window wall, `u` along the
// corridor. Kept clear of the doorway and of the way through a partition.
import type { PropKind } from './interiors';

export type StoreyUse = 'offices' | 'flats' | 'storeroom' | 'wards' | 'house';

/** A room: across from `corr` (the corridor wall's face) to `outer` (the window wall's), along from
 *  u0 to u1, its doorway onto the corridor at `door`; `k` counts the floor's rooms; floor f of n. */
export interface UnitKit {
  spacious?: boolean;
  corr: number; outer: number; u0: number; u1: number; door: number; k: number; f: number; n: number;
  wall(a0: number, a1: number, d0: number, d1: number): void;
  prop(kind: PropKind, a0: number, a1: number, d0: number, d1: number, h: number): void;
}

const T = 0.3, GAP = 1.0;

/** How long a room runs along the corridor, for a use (and how deep the rooms are). */
export function unitLength(use: StoreyUse, deep: number): number {
  switch (use) {
    case 'offices': return deep >= 6 ? 7.2 : 4.8;
    case 'flats': return deep >= 7.5 ? 6.4 : 5.2;
    case 'storeroom': return 4.4;
    case 'wards': return 5.2;
    case 'house': return 3.8;
  }
}

/** A room's own frame and what's kept clear in it. */
function frame(k: UnitKit) {
  const dir = Math.sign(k.outer - k.corr), w = Math.abs(k.outer - k.corr), len = k.u1 - k.u0;
  // All rooms have an entrance. Only a deep flat adds a bedroom doorway.
  let partition: number | undefined, doorway = 0;
  /** Something `x0..x1` across from the corridor and `v0..v1` along, if it fits and is clear. */
  const put = (kind: PropKind, x0: number, x1: number, v0: number, v1: number, h: number) => {
    if (x0 < 0.02 || x1 > w - 0.02 || v0 < k.u0 + 0.02 || v1 > k.u1 - 0.02) return false;
    if (x1 > 0 && x0 < 1.4 && v1 > k.door - 0.9 && v0 < k.door + 0.9) return false;
    if (partition !== undefined && x1 > partition - 1.1 && x0 < partition + 1.1 &&
        v1 > doorway - 0.8 && v0 < doorway + 0.8) return false;
    k.prop(kind, k.corr + dir * x0, k.corr + dir * x1, v0, v1, h);
    return true;
  };
  /** A wall across the room's whole length at x (parallel to the corridor), a doorway at `gap`. */
  const split = (x: number, gap: number) => {
    k.wall(k.corr + dir * (x - T / 2), k.corr + dir * (x + T / 2), k.u0, gap - GAP / 2);
    k.wall(k.corr + dir * (x - T / 2), k.corr + dir * (x + T / 2), gap + GAP / 2, k.u1);
    partition = x; doorway = gap;
  };
  return { w, len, put, split, mid: (k.u0 + k.u1) / 2 };
}

/** A chair either side of a table running along (center v), x0..x1 across. */
function chairs(put: ReturnType<typeof frame>['put'], x0: number, x1: number, v: number, half: number): void {
  put('seat', x0 - 0.45, x0, v - 0.225, v + 0.225, 0.45);
  put('seat', x1, x1 + 0.45, v - 0.225, v + 0.225, 0.45);
  if (half > 0.9) { put('seat', x0 - 0.45, x0, v - half + 0.3, v - half + 0.75, 0.45); put('seat', x1, x1 + 0.45, v + half - 0.75, v + half - 0.3, 0.45); }
}

const ROOMS: Record<StoreyUse, (k: UnitKit) => void> = {
  offices(k) {
    const { w, put, mid } = frame(k);
    // Every fourth room's a meeting room: a long table and its chairs.
    if (k.k % 4 === 3 && w >= 4.2) {
      const x0 = w / 2 - 0.6, x1 = w / 2 + 0.6, half = Math.min(1.6, (k.u1 - k.u0) / 2 - 1.2);
      if (put('table', x0, x1, mid - half, mid + half, 0.75)) chairs(put, x0, x1, mid, half);
      return;
    }
    // Desks facing the window wall, in rows; a cabinet by the door.
    for (let x = w - 1.6; x >= 1.6; x -= 2.6) {
      for (let v = k.u0 + 0.5; v + 1.4 <= k.u1 - 0.4; v += k.spacious ? 2.25 : 1.8) {
        if (put('desk', x, x + 0.7, v, v + 1.4, 0.75)) put('seat', x - 0.5, x - 0.05, v + 0.475, v + 0.925, 0.45);
      }
    }
    put('shelf', 0.05, 0.5, k.door + 1.0, k.door + 2.2, 1.6);
  },
  flats(k) {
    const { w, put, split, mid } = frame(k);
    // A deep apartment: the living room on the corridor side, the bedroom by the windows behind it.
    const bed = w >= 7.5 ? w * 0.5 : w - 2.3;
    if (w >= 7.5) split(bed, k.door < mid ? k.u1 - 1.2 : k.u0 + 1.2);
    // Kitchen worktop along the far end wall, a table and chairs, a sofa.
    const far = k.door < mid ? k.u1 : k.u0, s = Math.sign(k.door - far);
    // Keep the run inside the end wall. A zero setback is rejected by put().
    if(k.spacious && bed>2 && k.u1-k.u0>4.25) {
      const start=far+s*.18,end=start+s*.62;
      const edge=Math.min(bed-.32,3.45);
      const run=(kind:PropKind,a:number,b:number,h:number)=>put(kind,a,b,Math.min(start,end),Math.max(start,end),h);
      if(edge>=2.85){
        run('fridge',.18,.9,1.88);
        run('counter',.9,edge-.7,.94);
        run('stove',edge-.7,edge,.94);
      }else run('counter',.18,edge,.94);
    }
    const tv = far + s * 1.9;
    if (put('table', 1.6, 2.4, Math.min(tv, tv + s * 0.8), Math.max(tv, tv + s * 0.8), 0.75)) chairs(put, 1.6, 2.4, tv + s * 0.4, 0);
    if (w >= 7.5) put('couch', bed - 1.05, bed - T / 2 - 0.05, mid - 1.0, mid + 1.0, 0.8);
    // The bed's head against the window wall; a wardrobe beside it.
    put('bed', w - 2.05, w - 0.05, mid - 0.75, mid + 0.75, 0.55);
    put('shelf', w - 0.6, w - 0.05, Math.min(k.u1 - 0.1, mid + 1.0), Math.min(k.u1 - 0.1, mid + 2.0), 1.9);
  },
  storeroom(k) {
    const { w, put, mid } = frame(k);
    if (k.k === 0) {
      // The office: the desk under the window, the safe's corner, a filing cabinet.
      if (put('desk', w - 1.0, w - 0.3, mid - 0.8, mid + 0.8, 0.78)) put('seat', w - 1.5, w - 1.05, mid - 0.225, mid + 0.225, 0.45);
      put('shelf', 0.05, 0.5, k.door + 1.0, k.door + 2.2, 1.6);
      return;
    }
    if (k.k === 1) {
      // The staff room: a table and chairs, a sofa, a fridge.
      if (put('table', w / 2 - 0.4, w / 2 + 0.4, mid - 0.6, mid + 0.6, 0.75)) chairs(put, w / 2 - 0.4, w / 2 + 0.4, mid, 0);
      put('couch', w - 0.9, w - 0.05, mid - 1.0, mid + 1.0, 0.8);
      put('fridge', 0.05, 0.75, k.u1 - 0.75, k.u1 - 0.05, 1.8);
      return;
    }
    // Stock on racks in rows across the room, an aisle along the corridor wall.
    for (let v = k.u0 + 0.3; v + 0.6 <= k.u1 - 0.3; v += 1.7) put('rack', 1.4, w - 0.1, v, v + 0.6, 2.2);
  },
  wards(k) {
    const { w, put } = frame(k);
    // Beds, heads to the window wall, a curtain between them.
    for (let v = k.u0 + 0.4; v + 1.0 <= k.u1 - 0.3; v += 2.4) {
      put('bed', w - 2.2, w - 0.1, v, v + 1.0, 0.6);
      put('curtain', w - 2.4, w - 0.05, v + 1.7, v + 1.76, 2.1);
    }
  },
  house(k) {
    const { w, put, mid } = frame(k);
    // The last room up is the bathroom; the rest bedrooms.
    if (k.k === 0 && k.u1 - k.u0 < 4.2) {
      put('counter', w - 0.6, w - 0.05, mid - 0.6, mid + 0.6, 0.85);
      return;
    }
    put('bed', w - 2.05, w - 0.05, mid - 0.75, mid + 0.75, 0.55);
    put('shelf', 0.05, 0.6, k.door < mid ? k.u1 - 1.4 : k.u0 + 0.2, k.door < mid ? k.u1 - 0.2 : k.u0 + 1.4, 1.9);
  },
};

/** Furnishes one room of a floor for its use. */
export const furnishUnit = (use: StoreyUse, k: UnitKit): void => ROOMS[use](k);
