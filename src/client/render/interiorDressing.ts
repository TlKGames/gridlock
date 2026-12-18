// The things a room keeps against its walls (render/interiors.ts): a venue's signature piece on the
// wall across from the door (a gas kiosk's drinks coolers, a diner's jukebox, a club's speaker
// stacks, a precinct's filing cabinets), then smaller pieces spaced along the walls: plants, crates,
// drums, a water cooler. Looks only, shallow and kept clear of the door, the furniture and anywhere
// someone stands to work; per room from its own seed.
import type { Rect } from '../../shared/math';
import { Rng } from '../../shared/rng';
import type { Interior } from '../../shared/world/interiors';
import { WORLD } from '../../shared/world/worldSpec';
import type { ShelfGoods } from '../../shared/packs/types';
import { goodsOf } from './fixtureStock';

/** A box of a piece: in from the piece's footprint by `inset` (negative overhangs), from `y` up `h`. */
type Part = [inset: number, y: number, h: number, color: string];
/** A piece: `w` along the wall, `d` out from it. */
interface Piece { w: number; d: number; parts: Part[] }
interface Kit { signature?: Piece[]; along: Piece[] }

const p = (w: number, d: number, ...parts: Part[]): Piece => ({ w, d, parts });
const PLANT = p(0.7, 0.7, [.16, 0, .4, '#88553c'], [.13, .4, .06, '#aa7253'],
  [.3, .46, .26, '#58442e'], [.1, .63, .26, '#305e39'], [.03, .89, .31, '#467745'], [.16, 1.2, .19, '#639252']);
const COOLER = p(0.95, 0.72, [0, 0, 2.05, '#d9dee3'], [0.06, 2.05, 0.02, '#8fcfff']);
const ICE = p(1.1, 0.6, [0, 0, 0.95, '#eef2f5'], [0.05, 0.95, 0.02, '#2d6fb5']);
const CABINET = p(0.5, 0.62, [0, 0, 1.32, '#7d8288'], [0.04, 1.32, 0.02, '#9aa0a6']);
const WATER = p(0.38, 0.38, [0, 0, 1.0, '#e6e9ec'], [0.06, 1.0, 0.32, '#5aa7e0']);
const PALLET = p(1.2, 1.0, [0, 0, 0.14, '#a8865a'], [0.04, 0.14, 1.1, '#c9b28a']);
const DRUM = p(0.6, 0.6, [0.02, 0, 0.9, '#2d5f8a'], [0.1, 0.9, 0.02, '#1f4566']);
const SPEAKER = p(0.85, 0.72, [0, 0, 1.75, '#18181a'], [0.08, 1.75, 0.02, '#3a3a40']);
const JUKEBOX = p(0.95, 0.62, [0, 0, 1.45, '#7a2a2a'], [0.06, 1.45, 0.05, '#f2c14e']);
const SHELF = p(1.6, 0.4, [0, 0, 1.9, '#6b4a30'], [0.03, 1.9, 0.02, '#8a6444']);
const TV = p(1.4, 0.45, [0, 0, 0.55, '#2a2a2c'], [0.12, 0.55, 0.06, '#111114']);
const MAILBOXES = p(1.8, 0.32, [0, 0, 1.5, '#8a8f94'], [0.03, 1.5, 0.02, '#aab0b5']);
const CHEST = p(1.2, 0.52, [0, 0, 1.05, '#b3261e'], [0.03, 1.05, 0.03, '#5a5e64']);
const TYRES = p(0.72, 0.72, [0.02, 0, 0.95, '#1c1c1e'], [0.2, 0.95, 0.01, '#333336']);
const PRINTER = p(0.65, 0.55, [0, 0, 1.0, '#d5d7d9'], [0.05, 1.0, 0.03, '#4a4e54']);
const RACK = p(0.9, 0.5, [0, 0, 1.4, '#3a3a3e'], [0.04, 1.4, 0.02, '#c0392b']);
const BARREL = p(0.65, 0.65, [0.03, 0, 1.0, '#6a4a2e'], [0.1, 1.0, 0.02, '#4a3420']);
const CRATE = p(0.8, 0.7, [0, 0, 0.7, '#8a6a40'], [0.05, 0.7, 0.02, '#a8885a']);

const MODERN: Partial<Record<Interior['layout'], Kit>> = {
  // A gun shop is a shop too: display racks and a plant, nothing only a grocer would keep.
  shop: { along: [RACK, PLANT] },
  kiosk: { signature: [COOLER, COOLER], along: [ICE, RACK] },
  showroom: { along: [PLANT] },
  diner: { signature: [JUKEBOX], along: [PLANT] },
  club: { signature: [SPEAKER, SPEAKER], along: [SPEAKER, PLANT] },
  warehouse: { signature: [PALLET, PALLET, PALLET], along: [PALLET, DRUM, DRUM] },
  bank: { signature:[CABINET,CABINET],along:[PLANT,WATER] },
  hospital:{signature:[CABINET,CABINET],along:[WATER,PLANT]},
  vet:{signature:[CABINET,COOLER],along:[WATER,CABINET]},
  post_office:{signature:[MAILBOXES,MAILBOXES],along:[PRINTER,CABINET]},
  newsroom:{signature:[TV,TV],along:[PRINTER,CABINET,WATER]},
  race_office:{signature:[TV],along:[CABINET,PRINTER]},
  courthouse:{signature:[SHELF,SHELF],along:[CABINET,WATER]},
  city_hall:{signature:[CABINET,CABINET],along:[PRINTER,WATER,PLANT]},
  law_office:{signature:[SHELF,SHELF],along:[CABINET,PRINTER]},
  bail_bonds:{signature:[CABINET],along:[PRINTER,WATER]},
  seafood:{signature:[ICE,COOLER],along:[ICE]},
  plant:{signature:[DRUM,DRUM],along:[PALLET,CHEST]},
  orphanage:{signature:[SHELF],along:[TV,PLANT]},
  mess:{signature:[COOLER,COOLER],along:[WATER]},
  arcade:{signature:[SPEAKER,SPEAKER],along:[JUKEBOX]},
  barroom:{signature:[JUKEBOX],along:[SPEAKER,TV]},
  saloon:{signature:[SHELF],along:[BARREL]},
  stripclub:{signature:[SPEAKER,SPEAKER],along:[PLANT]},
  stripclub_vip:{signature:[SPEAKER,SPEAKER],along:[PLANT]},
  stripclub_dive:{signature:[JUKEBOX],along:[SPEAKER]},
  precinct: { signature: [CABINET, CABINET, CABINET, CABINET], along: [WATER, CABINET, PLANT] },
  tower: { along: [PLANT] },
  apartments: { signature: [MAILBOXES], along: [PLANT] },
  casino: { along: [PLANT] },
  home: { signature: [SHELF], along: [TV, PLANT] },
  flats: { signature: [SHELF], along: [TV, PLANT] },
  office: { signature: [WATER], along: [CABINET, PRINTER, PLANT] },
  workshop: { signature: [CHEST, CHEST], along: [TYRES, DRUM, PALLET] },
};
const OLD: Kit = { along: [BARREL, CRATE, BARREL] };

// Pieces that say what a shop sells, by what its shelves hold (the place's pack `shelves`).
const AMMO = p(0.9, 0.55, [0, 0, 0.42, '#4a5a34'], [0.05, 0.42, 0.02, '#c9a227'], [0.3, 0.44, 0.02, '#2a2a2a']);
const TARGET = p(0.6, 0.12, [0, 0, 1.75, '#e8e2d0'], [0.2, 1.75, 0.02, '#c0281e']);
const VEST = p(0.55, 0.4, [0.12, 0, 1.1, '#3a3c40'], [0, 1.1, 0.42, '#5a6a3a']);
const FRIDGE = p(1.0, 0.72, [0, 0, 2.0, '#2a2d31'], [0.05, 2.0, 0.02, '#9fd8f0']);
const PRODUCE = p(1.1, 0.7, [0, 0, 0.72, '#8a6a40'], [0.06, 0.72, 0.1, '#d8402f'], [0.55, 0.72, 0.1, '#e8a020']);
const LOTTO = p(0.6, 0.4, [0, 0, 1.4, '#1d5fc4'], [0.04, 1.4, 0.03, '#f7c62f']);
const SAFE = p(0.9, 0.8, [0, 0, 1.3, '#2a2d31'], [0.06, 1.3, 0.02, '#4a4e54']);
const GUITAR = p(0.42, 0.36, [0.12, 0, 0.95, '#a8642a'], [0.16, 0.95, 0.12, '#2a1c14']);
const BY_GOODS: Partial<Record<ShelfGoods, Kit>> = {
  secondhand: { signature: [SAFE], along: [GUITAR, TV, GUITAR, PLANT] },
  guns: { signature: [TARGET, AMMO, AMMO, TARGET], along: [AMMO, VEST, RACK] },
  groceries: { signature: [FRIDGE, FRIDGE, FRIDGE], along: [PRODUCE, LOTTO, PLANT] },
};

type Add = (r: Rect, y: number, h: number, color: string) => void;
const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
const grow = (r: Rect, m: number): Rect => ({ x0: r.x0 - m, y0: r.y0 - m, x1: r.x1 + m, y1: r.y1 + m });
const around = (x: number, y: number, m: number): Rect => ({ x0: x - m, y0: y - m, x1: x + m, y1: y + m });

/** Dresses the room; returns what it stood against the walls (where it stands, how tall), so what
 *  hangs on them (render/wallDecor.ts) keeps clear. */
export function dressRoom(i: Interior, add: Add, windows:Rect[]=[]): { r: Rect; h: number }[] {
  const goods = goodsOf(i.layout, i);
  const kit = WORLD.modern ? (goods && BY_GOODS[goods]) || MODERN[i.layout] : OLD;
  const stood: { r: Rect; h: number }[] = [];
  if (!kit) return stood;
  const room = i.room, rng = new Rng(i.building * 7919 + 31);
  const cx = (room.x0 + room.x1) / 2, cy = (room.y0 + room.y1) / 2;
  // Keep clear: furniture, the door, wherever someone stands, the vault, the stairs and elevator.
  const keep: Rect[] = i.props.map((q) => grow(q.rect, 0.75));
  keep.push(...windows.map(r=>grow(r,.25)));
  keep.push(around(i.place.x, i.place.y, 2.4));
  for (const s of [i.counter, i.clerk, i.desk, i.bench, i.lift, ...i.guards.map((g) => g.spot), ...(i.wings ?? [])]) if (s) keep.push(around(s.x, s.y, 0.9));
  if (i.vault) keep.push(grow(i.vault.room, 0.3));
  if (i.stairs) keep.push(grow(i.stairs.rect, 0.6));
  for (const z of i.zones ?? []) keep.push(z.rect); // a kitchen or a ward is dressed by its layout
  const placed: Rect[] = [];
  let cooler = false;

  // Each wall's face into the room: an edge line, which way is in, and how far it runs.
  const faces = i.walls.flatMap((w) => {
    const r = w.rect, horiz = r.x1 - r.x0 >= r.y1 - r.y0;
    const len = horiz ? r.x1 - r.x0 : r.y1 - r.y0;
    if (len < 2.4) return [];
    const dir = horiz ? Math.sign(cy - (r.y0 + r.y1) / 2) || 1 : Math.sign(cx - (r.x0 + r.x1) / 2) || 1;
    const line = horiz ? (dir > 0 ? r.y1 : r.y0) : dir > 0 ? r.x1 : r.x0;
    const a0 = horiz ? r.x0 : r.y0;
    const far = Math.hypot((horiz ? (r.x0 + r.x1) / 2 : line) - i.place.x, (horiz ? line : (r.y0 + r.y1) / 2) - i.place.y);
    return [{ horiz, dir, line, a0, len, far }];
  }).sort((a, b) => b.far - a.far);

  const footprint = (f: (typeof faces)[number], at: number, w: number, d: number): Rect => {
    const n0 = f.line + (f.dir > 0 ? 0.02 : -0.02 - d), n1 = n0 + d;
    return f.horiz ? { x0: at, x1: at + w, y0: n0, y1: n1 } : { x0: n0, x1: n1, y0: at, y1: at + w };
  };
  const fits = (r: Rect) => r.x0 >= room.x0 && r.x1 <= room.x1 && r.y0 >= room.y0 && r.y1 <= room.y1
    && !keep.some((k) => overlaps(k, r)) && !placed.some((k) => overlaps(grow(k, 0.05), r));
  const put = (piece: Piece, r: Rect) => {
    if (piece === WATER && cooler) piece = PLANT;
    if (piece === WATER) cooler = true;
    placed.push(r);
    stood.push({ r, h: Math.max(...piece.parts.map(([, y, h]) => y + h)) });
    for (const [m, y, h, c] of piece.parts) add(grow(r, -m), y, h, c);
  };

  // The signature run: centered on the wall across from the door, or slid along it to fit.
  const sig = kit.signature;
  if (sig && faces.length) {
    const f = faces[0], total = sig.reduce((s, q) => s + q.w, 0), d = Math.max(...sig.map((q) => q.d));
    for (const off of [0, 1.5, -1.5, 3, -3, 4.5, -4.5]) {
      const start = f.a0 + (f.len - total) / 2 + off;
      if (start < f.a0 + 0.3 || start + total > f.a0 + f.len - 0.3) continue;
      if (!fits(footprint(f, start, total, d))) continue;
      let at = start;
      for (const q of sig) { put(q, footprint(f, at, q.w, q.d)); at += q.w; }
      break;
    }
  }
  // Then the smaller pieces, a few meters apart down every wall.
  for (const f of faces) {
    for (let at = f.a0 + rng.range(0.8, 2.2); at < f.a0 + f.len - 0.8;) {
      const q = rng.pick(kit.along), r = footprint(f, at, q.w, q.d);
      if (at + q.w <= f.a0 + f.len - 0.8 && fits(r)) { put(q, r); at += q.w + rng.range(2.2, 4.5); } else at += 0.6;
    }
  }
  return stood;
}
