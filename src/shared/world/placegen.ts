// Assigns services (shops, hospitals, precincts...), purchasable properties and the radio studios to lots.
import { dist2, type Rect, rectH, rectW } from '../math';
import { DISTRICTS, INTERIOR_PLANS, PROPERTIES, SERVICES, STUDIOS, ZONES, zoneIndex } from '../packs';
import type { Rng } from '../rng';
import type { InteriorLayout, ServiceSpec, SquareHint } from '../packs/types';
import { type Block, DIR_VEC, Dir, type Lot, type Obstacle, type Place, SIDEWALK_W } from './cityTypes';
import { PORTICO_MIN_H, porticoObstacles, porticoOf, porticoRecess } from './portico';
import { GAS_MIN_DEPTH, GAS_MIN_FRONTAGE, gasLayout, KIOSK_DEPTH, KIOSK_MIN_WIDTH } from './gas';
import { VERBS } from '../verbs';
import { type Grounds, groundsFit, groundsRoom, layoutGrounds } from './grounds';
import { FLOOR_H } from './levels';
import { GROUNDS_KINDS } from './groundsKinds';

/** How far out (0 the middle of the map, 1 its edge) the outskirts begin (ServiceSpec.outskirts). */
const OUTSKIRTS = 0.55;

const INWARD = [Math.PI / 2, Math.PI, -Math.PI / 2, 0];
const PAD_DEPTH = 10;

function frontDepth(lot: Lot): number {
  return lot.front === Dir.N || lot.front === Dir.S ? rectH(lot.rect) : rectW(lot.rect);
}

/** Door point on the building's street side, and a pad point for vehicles. */
export function frontPoints(lot: Lot): { door: { x: number; y: number }; pad: { x: number; y: number; angle: number } } {
  const b = lot.building!.rect, r = lot.rect;
  const f = lot.front === -1 ? Dir.S : lot.front;
  const [dx, dy] = DIR_VEC[f];
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  const bx = dx > 0 ? b.x1 : dx < 0 ? b.x0 : cx;
  const by = dy > 0 ? b.y1 : dy < 0 ? b.y0 : cy;
  const lx = dx > 0 ? r.x1 : dx < 0 ? r.x0 : cx;
  const ly = dy > 0 ? r.y1 : dy < 0 ? r.y0 : cy;
  const strip = Math.abs(lx - bx) + Math.abs(ly - by);
  const padOff = strip >= 7 ? -strip / 2 : SIDEWALK_W + 2.6;
  return {
    door: { x: bx + dx * 0.9, y: by + dy * 0.9 },
    pad: { x: lx + dx * padOff, y: ly + dy * padOff, angle: INWARD[f] },
  };
}

/** The building with its front pushed back to clear a vehicle pad, or null when too little's left. */
function padded(lot: Lot): Rect | null {
  if (!lot.building || lot.front < 0 || frontDepth(lot) < PAD_DEPTH + 12) return null;
  const b = { ...lot.building.rect };
  switch (lot.front) {
    case Dir.N: b.y0 = Math.max(b.y0, lot.rect.y0 + PAD_DEPTH); break;
    case Dir.S: b.y1 = Math.min(b.y1, lot.rect.y1 - PAD_DEPTH); break;
    case Dir.W: b.x0 = Math.max(b.x0, lot.rect.x0 + PAD_DEPTH); break;
    case Dir.E: b.x1 = Math.min(b.x1, lot.rect.x1 - PAD_DEPTH); break;
  }
  return rectW(b) >= 8 && rectH(b) >= 8 ? b : null;
}

function carvePad(lot: Lot): boolean {
  const b = padded(lot);
  if (b) Object.assign(lot.building!.rect, b);
  return !!b;
}

/** Gas station: the building shrinks to a single-story kiosk at the back of the lot; the front is
 *  the forecourt, whose pump islands and price-sign pole become solid obstacles (world/gas.ts). */
function makeGasStation(lot: Lot, obstacles: Obstacle[]): void {
  const b = lot.building!, r = b.rect;
  const along = lot.front === Dir.N || lot.front === Dir.S;
  const a0 = along ? r.x0 : r.y0, a1 = along ? r.x1 : r.y1;
  const w = Math.max(KIOSK_MIN_WIDTH, Math.min(16, a1 - a0 - 6)), am = (a0 + a1) / 2;
  switch (lot.front) {
    case Dir.N: b.rect = { x0: am - w / 2, x1: am + w / 2, y0: r.y1 - KIOSK_DEPTH, y1: r.y1 }; break;
    case Dir.S: b.rect = { x0: am - w / 2, x1: am + w / 2, y0: r.y0, y1: r.y0 + KIOSK_DEPTH }; break;
    case Dir.W: b.rect = { x0: r.x1 - KIOSK_DEPTH, x1: r.x1, y0: am - w / 2, y1: am + w / 2 }; break;
    default: b.rect = { x0: r.x0, x1: r.x0 + KIOSK_DEPTH, y0: am - w / 2, y1: am + w / 2 };
  }
  b.h = 4.2;
  b.kind = 'block';
  const g = gasLayout(lot);
  for (const rect of g.islands) obstacles.push({ rect, h: 1.7, color: '#d9dde2', kind: 'pump' });
  obstacles.push({ rect: { x0: g.sign.x - 0.25, x1: g.sign.x + 0.25, y0: g.sign.y - 0.25, y1: g.sign.y + 0.25 }, h: 7, color: '#c9ccd0', kind: 'pole' });
}

/** A hand-made floor plan (the bank's vault, the precinct's cells, a strip club's stages) needs a
 *  building it fits; the generated layouts fit any but a lobby, which needs stories over it. */
function planFits(interior: InteriorLayout | undefined, l: Lot): boolean {
  // An apartment building or a tower's lobby has floors above it: two stories at least.
  if ((interior === 'apartments' || interior === 'tower') && (!l.building || l.building.h < 2 * FLOOR_H + 0.2)) return false;
  const plan = interior ? INTERIOR_PLANS[interior] : undefined;
  if (!plan || !l.building) return true;
  const b = l.building.rect, ns = l.front === Dir.N || l.front === Dir.S;
  return (ns ? rectW(b) : rectH(b)) >= plan.w + 0.6 && (ns ? rectH(b) : rectW(b)) >= plan.d + 0.6;
}

/** planFits, for a service with a portico (world/portico.ts): what's left of the building once it's
 *  set back for one. */
function serviceFits(spec: ServiceSpec, l: Lot): boolean {
  if (spec.front !== 'portico') return planFits(spec.interior, l);
  const plan = spec.interior ? INTERIOR_PLANS[spec.interior] : undefined;
  const b = l.use === 'building' ? porticoRecess(l, (plan?.d ?? 8) + 0.6) : null;
  return !!b && (!plan || (l.front === Dir.N || l.front === Dir.S ? rectW(b) : rectH(b)) >= plan.w + 0.6);
}

/** Sets the building back and stands the portico on its front (its columns solid). */
function buildPortico(spec: ServiceSpec, lot: Lot, obstacles: Obstacle[]): void {
  const plan = spec.interior ? INTERIOR_PLANS[spec.interior] : undefined;
  const b = lot.building!;
  b.rect = porticoRecess(lot, (plan?.d ?? 8) + 0.6)!;
  b.h = Math.max(b.h, PORTICO_MIN_H);
  lot.portico = true;
  obstacles.push(...porticoObstacles(porticoOf(lot)));
}

const frontage = (l: Lot) => (l.front === Dir.N || l.front === Dir.S ? rectW(l.rect) : rectH(l.rect));
const area = (l: Lot) => (l.building ? rectW(l.building.rect) * rectH(l.building.rect) : 0);

export class PlaceBuilder {
  readonly services: Place[] = [];
  readonly properties: Place[] = [];
  readonly studios: Place[] = [];
  readonly grounds: Grounds[] = [];

  constructor(private rng: Rng, readonly lots: Lot[], readonly blocks: Block[], private obstacles: Obstacle[], private districts = DISTRICTS, private omit:ReadonlySet<string> = new Set()) {}

  build(): void {
    SERVICES.forEach((spec, si) => { if (!spec.late) this.place(si); });
    this.buildProperties();
  }

  /** The services marked `late` (ServiceSpec), each where it fits among what's already placed,
   *  with their own `rng`, so adding one moves nothing else. */
  buildLate(rng: Rng): void {
    const saved = this.rng;
    this.rng = rng;
    SERVICES.forEach((spec, si) => { if (spec.late) this.place(si); });
    this.rng = saved;
  }

  private place(si: number): void {
      const spec = SERVICES[si];
      if (!spec.count || this.omit.has(spec.id) || (spec.id==='armory' && this.omit.has('base'))) return;
      const zones = new Set(spec.zones.map(zoneIndex));
      const t = VERBS[spec.verb];
      const fits = (l: Lot) => serviceFits(spec, l);
      // A campus service takes the shed laid out for it (world/campus.ts), a walled site's service its
      // building (world/walledSite.ts), a circuit's its race office (world/circuit.ts); nothing else does.
      const want = (l: Lot) => spec.campus || spec.walled || spec.circuit ? l.campus === si && this.free(l) : zones.has(l.zone) && this.free(l) && l.campus === undefined && l.premises === undefined && fits(l)
        && (!spec.outskirts || this.outward(l) >= OUTSKIRTS)
        // A back alley's lot (world/alleys.ts) has no room out front for a forecourt or a pad.
        && (!l.alley || (!t.pad && t.site !== 'forecourt' && t.site !== 'grounds'))
        && (t.site === 'grounds' ? (GROUNDS_KINDS[spec.verb]?.fit(l, this) ?? groundsFit(l)) : t.site === 'compound' ? l.use === 'pad' : t.site === 'clearing' ? l.use === 'building' && l.front >= 0
          : t.site === 'forecourt' ? l.use === 'building' && l.front >= 0 && frontDepth(l) >= GAS_MIN_DEPTH && frontage(l) >= GAS_MIN_FRONTAGE
          : l.use === 'building' && l.front >= 0 && (!t.pad || !!padded(l)));
      // A fragmented industrial district can lack a free block after
      // Swiftbox opens. Keep snowplows available from a nearby urban yard.
      if (this.districts !== DISTRICTS && spec.id==='public_works' && !this.lots.some(want)) {
        for(const zone of ['docks','commercial','midtown','residential']) zones.add(zoneIndex(zone));
      }
      // Away from another verb's places where it can be (ServiceSpec.apart), else wherever it fits.
      const away = spec.apart && this.lots.some((l) => want(l) && this.clearOf(l, spec.apart!)) ? (l: Lot) => want(l) && this.clearOf(l, spec.apart!) : want;
      let nth = 0;
      // A zoo takes the roomiest park that fits (world/grounds.ts); a ranch or a works, any. One on
      // a square if it says so (nearest one if none is free there), the rest as usual.
      const zoo = t.site === 'grounds' && !GROUNDS_KINDS[spec.verb];
      const rank = spec.near ? this.nearOf(spec.near) : zoo ? (l: Lot) => -groundsRoom(l) : spec.onSquare === 'large' ? this.nearOf('square') : undefined;
      for (const lot of this.withSquare(spec.onSquare, away, spec.count, (w, n) => this.choose(w, n, 260, rank))) {
        if (t.pad && !carvePad(lot)) continue;
        if (t.site === 'forecourt') makeGasStation(lot, this.obstacles);
        if (spec.front === 'portico') buildPortico(spec, lot, this.obstacles);
        lot.service = si;
        // Each its own name where the pack gives several (two ranches in one district).
        const name = `${spec.names?.[nth++ % spec.names.length] ?? spec.name}, ${this.districtOf(lot)}`;
        lot.name = name;
        if (t.site === 'grounds') {
          // Fenced off the park (world/grounds.ts); its place is the gate. A ranch or a works
          // (world/groundsKinds.ts) fills the park; its place is its own (the barn door), its pad too.
          const r = GROUNDS_KINDS[spec.verb]?.layout(lot, spec, this.services.length, this.obstacles, this);
          const g = r?.g ?? layoutGrounds(lot, spec, this.services.length, this.obstacles), at = r?.door ?? g.gate;
          this.grounds.push(g);
          this.services.push({ id: this.services.length, lot: lot.id, verb: spec.verb, spec: si, x: at.x, y: at.y, pad: r?.pad ?? { ...g.gate, angle: 0 }, name });
          continue;
        }
        if (t.site === 'compound' || t.site === 'clearing') {
          if (t.site === 'clearing') { lot.building = undefined; lot.use = 'pad'; }
          const cx = (lot.rect.x0 + lot.rect.x1) / 2, cy = (lot.rect.y0 + lot.rect.y1) / 2;
          this.services.push({ id: this.services.length, lot: lot.id, verb: spec.verb, spec: si, x: cx, y: cy, pad: { x: cx, y: cy, angle: 0 }, name });
          lot.pad = { x: cx, y: cy, angle: 0 };
          continue;
        }
        lot.building!.sign = spec.sign;
        const p = frontPoints(lot);
        if (t.site === 'forecourt') {
          // Cars pull up at the pumps: the pad is the canopy's middle.
          const c = gasLayout(lot).canopy;
          p.pad = { x: (c.x0 + c.x1) / 2, y: (c.y0 + c.y1) / 2, angle: INWARD[lot.front] };
        }
        lot.door = p.door;
        lot.pad = p.pad;
        this.services.push({ id: this.services.length, lot: lot.id, verb: spec.verb, spec: si, x: p.door.x, y: p.door.y, pad: p.pad, name });
      }
  }

  private buildProperties(): void {
    PROPERTIES.forEach((spec, pi) => {
      const zones = new Set(spec.zones.map(zoneIndex));
      const houses = spec.zones.every((z) => ZONES[zoneIndex(z)].layout === 'houses');
      // A harbor's premises go only to the property laid out for them (ZoneSpec.premises).
      const premises = (l: Lot) => spec.premises ? l.premises !== undefined && ZONES[l.zone].premises?.[l.premises]?.id === spec.premises : l.premises === undefined;
      // An airport's own (the bar in its terminal) takes only the building laid out for it.
      const airside = (l: Lot) => l.airport === spec.airport && l.service === undefined && l.property === undefined && l.studio === undefined;
      const want = (l: Lot) => zones.has(l.zone) && (spec.airport ? airside(l) : this.free(l)) && l.campus === undefined && premises(l) && !!l.building && l.front >= 0
        && (houses ? l.use === 'yard' : l.use === 'building') && planFits(spec.interior, l);
      for (const lot of this.withSquare(spec.onSquare, want, spec.count, (w, n) => this.choose(w, n, 90))) {
        this.addProperty(lot, pi);
      }
    });
  }

  addProperty(lot: Lot, pi: number): void {
    const spec = PROPERTIES[pi];
    lot.property = pi;
    const p = frontPoints(lot);
    lot.door = p.door;
    lot.pad = p.pad;
    lot.propertyId = this.properties.length;
    // (An airport's building keeps its name: the bar is the terminal's.)
    const name = spec.airport && lot.name ? `${spec.name}, ${lot.name}` : `${spec.name}, ${this.districtOf(lot)}`;
    if (!spec.airport) lot.name = name;
    this.properties.push({ id: this.properties.length, lot: lot.id, verb: spec.kind, spec: pi, x: p.door.x, y: p.door.y, pad: p.pad, name });
  }

  /** The radio studios (STUDIOS), each in a building in one of its zones (anywhere in town if
   *  there's none free there). Picked after everything else, with their own `rng`, so adding them
   *  moves nothing already placed. */
  buildStudios(rng: Rng): void {
    const saved = this.rng;
    this.rng = rng;
    STUDIOS.forEach((spec, si) => {
      const zones = new Set(spec.zones.map(zoneIndex));
      const building = (l: Lot) => this.free(l) && l.campus === undefined && l.premises === undefined && l.use === 'building' && !!l.building && l.front >= 0;
      const lot = this.choose((l) => building(l) && zones.has(l.zone), 1, 0)[0] ?? this.choose(building, 1, 0)[0];
      if (!lot) return;
      lot.studio = si;
      lot.name = spec.name;
      const p = frontPoints(lot);
      lot.door = p.door;
      lot.pad = p.pad;
      this.studios.push({ id: this.studios.length, lot: lot.id, verb: 'studio', spec: si, x: p.door.x, y: p.door.y, pad: p.pad, name: spec.name });
    });
    this.rng = saved;
  }

  private free(l: Lot): boolean {
    // (An airport's lots are its own: world/airportLots.ts.)
    return l.service === undefined && l.property === undefined && l.studio === undefined && l.airport === undefined;
  }

  /** How far out a lot is: 0 in the middle of the map, 1 at its edge (whichever axis is further). */
  private outward(l: Lot): number {
    if (!this.span) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const o of this.lots) { x0 = Math.min(x0, o.rect.x0); y0 = Math.min(y0, o.rect.y0); x1 = Math.max(x1, o.rect.x1); y1 = Math.max(y1, o.rect.y1); }
      this.span = { x0, y0, x1, y1 };
    }
    const s = this.span, cx = (l.rect.x0 + l.rect.x1) / 2, cy = (l.rect.y0 + l.rect.y1) / 2;
    return Math.max(Math.abs(cx - (s.x0 + s.x1) / 2) / ((s.x1 - s.x0) / 2), Math.abs(cy - (s.y0 + s.y1) / 2) / ((s.y1 - s.y0) / 2));
  }
  private span?: { x0: number; y0: number; x1: number; y1: number };

  private districtOf(lot: Lot): string {
    return this.districts[this.blocks[lot.block].district]?.name ?? 'Bayhaven';
  }

  /** `n` lots: one facing a town square first where `hint` asks for it and one's free that it wants
   *  (the biggest or the smallest: SquareHint), then the rest from `rest`. */
  private withSquare(hint: SquareHint | undefined, want: (l: Lot) => boolean, n: number, rest: (want: (l: Lot) => boolean, n: number) => Lot[]): Lot[] {
    const facing = hint ? this.lots.filter((l) => l.facesSquare !== undefined && want(l)) : [];
    if (!facing.length) return rest(want, n);
    const sq = facing.sort((a, b) => (hint === 'large' ? area(b) - area(a) : area(a) - area(b)) || a.id - b.id)[0];
    return [sq, ...rest((l) => l !== sq && want(l), n - 1)];
  }

  /** Distance² to the nearest lot of a zone, of a verb's places already placed ('verb:ranch'), or of
   *  a town square ('square'). */
  /** Whether a lot is at least `gap` meters from every place of `verb` placed so far. */
  private clearOf(l: Lot, { verb, gap }: { verb: string; gap: number }): boolean {
    const x = (l.rect.x0 + l.rect.x1) / 2, y = (l.rect.y0 + l.rect.y1) / 2;
    return this.services.every((s) => s.verb !== verb || dist2(x, y, s.x, s.y) >= gap * gap);
  }

  private nearOf(near: string): (l: Lot) => number {
    const mid = (l: Lot) => [(l.rect.x0 + l.rect.x1) / 2, (l.rect.y0 + l.rect.y1) / 2];
    const verb = near.startsWith('verb:') ? near.slice(5) : undefined;
    const zone = verb || near === 'square' ? -1 : zoneIndex(near);
    const theirs = this.lots.filter((l) => near === 'square' ? l.square !== undefined
      : verb ? l.service !== undefined && SERVICES[l.service]?.verb === verb : l.zone === zone).map(mid);
    return (l) => { const [x, y] = mid(l); return theirs.reduce((d, [ox, oy]) => Math.min(d, dist2(x, y, ox, oy)), Infinity); };
  }

  /** `rank`: nearest first by it (ServiceSpec.near), else at random; spread apart either way. */
  private choose(want: (l: Lot) => boolean, n: number, minGap: number, rank?: (l: Lot) => number): Lot[] {
    const pool = this.rng.shuffle(this.lots.filter(want));
    if (rank) { const d = new Map(pool.map((l) => [l, rank(l)])); pool.sort((a, b) => d.get(a)! - d.get(b)!); }
    const picked: Lot[] = [];
    const cx = (l: Lot) => (l.rect.x0 + l.rect.x1) / 2, cy = (l: Lot) => (l.rect.y0 + l.rect.y1) / 2;
    while (picked.length < n && pool.length) {
      let bestI = 0, bestD = -1;
      for (let k = 0; k < Math.min(pool.length, 60); k++) {
        let d = Infinity;
        for (const p of picked) d = Math.min(d, dist2(cx(p), cy(p), cx(pool[k]), cy(pool[k])));
        if (d > bestD) { bestD = d; bestI = k; }
      }
      if (picked.length && bestD < minGap * minGap * 0.25 && pool.length < 3) break;
      picked.push(pool.splice(bestI, 1)[0]);
    }
    return picked;
  }
}
