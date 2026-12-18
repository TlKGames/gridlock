import { residentView } from '../censusSnapshot';
// Life in the homeless camps (world/camps.ts): their people are census residents of no fixed
// address (campCensus.ts), each with a spot in a camp. Some stay in camp all day; the rest go out
// in the morning, drift around the streets (the bums of a zone's `drifters`: loitering, wandering,
// peeing on walls) and walk back to camp in the evening, where they're bedded down for the night.
// Nobody's anonymous: whoever you see is someone, with a name and a camp. The street side of it:
// a camp's people are there when you come near it, and by day each player's rough streets get
// their count of those out, drawn from the camps nearby. The usual despawn takes them away once
// nobody can see them, and they're wherever their hours say when next someone comes.
import { npcObserved } from './systems/streamIn';
import { rectContains } from '../../shared/math';
import { CAMPS, RULES, ZONES, pedIndex } from '../../shared/packs';
import type { Camp } from '../../shared/world/camps';
import { campBed } from '../../shared/world/campProps';
import { footDestination } from './ai/commute';
import { setTask } from './ai/tasks';
import { CampRecovery } from './campRecovery';
import { homeless } from './campCensus';
import type { Census, Resident } from './census';
import type { Ped } from './entities';
import { removePed, spawnPed } from './factory';
import { professionOf } from './professions';
import type { ResidentPool } from './residentPool';
import { inSight } from './systems/sightLines';
import { pedSpawn } from './systems/spawnPoints';
import type { World } from './world';

/** How far around a player the out-and-about are counted (m), the share of those that loiter
 *  rather than drift, and how far from their camp they go by day (m). */
const RANGE = 170, LOITER = 0.7, REACH = 1000;
/** The longest they set off home ahead of their hour (game minutes), and how much longer the
 *  streets are than straight there. */
const LEAD_MAX = 240, ROUTE = 1.4;
/** Within this (m) of a player who can see it, someone due home walks in rather than being there. */
const SEEN = 80;
/** Night, when they're bedded down rather than up and about the camp (minutes of the day). */
const NIGHT = [22 * 60, 6 * 60];

type State = 'home' | 'leaving' | 'out' | 'returning';

/** A camp's way (world/camps.ts) from its street end in to where `spot`'s leg leaves it: kept
 *  clear, so walked by its bends rather than straight across the camp. */
const wayIn = (camp: Camp, spot: Camp['spots'][number]) => camp.way.slice(0, spot.join + 1).map((q) => ({ ...q }));

const hash = (n: number) => { let h = Math.imul(n ^ 0x2c1b3c6d, 0x297a2d39); h ^= h >>> 15; return (Math.imul(h, 0x85ebca6b) ^ (h >>> 13)) >>> 0; };
const within = (m: number, from: number, to: number) => ((m - from + 1440) % 1440) < ((to - from + 1440) % 1440);

export class CampLife {
  private people: Resident[] = [];
  private campOf = new Map<Resident, Camp>();
  /** The camp people out in the street now, and where each is in their day. */
  private state = new Map<Ped, State>();
  /** Those who made their way home out of sight (release), not yet back at their spot. */
  private away = new Set<Resident>();

  readonly recovery: CampRecovery;

  constructor(private w: World, private census: Census, private pool: ResidentPool) {
    this.refresh();
    this.recovery = new CampRecovery(w, census);
  }

  /** Who lives in which camp (again, after anyone's moved in or out). */
  refresh(): void {
    const byLot = new Map((this.w.city.camps ?? []).map((c) => [c.lot, c]));
    this.people = [];
    this.campOf.clear();
    for (const r of this.census.residents) {
      const view = residentView(this.census, r);
      const home = this.census.households[view.household - 1];
      const camp = !view.deceased && !view.moved && !home.gone && homeless(view) ? byLot.get(home.lot) : undefined;
      if (!camp?.spots[home.unit - 1]) continue;
      this.people.push(r);
      this.campOf.set(r, camp);
    }
  }

  /** In camp at `minutes` (time of day): those who stay, and the rest from their hour back to their
   *  hour out (each their own, in the pack's hours). */
  inCamp(r: Resident, minutes: number): boolean {
    const camp = this.campOf.get(r);
    if (!camp || !this.recovery.available(camp.lot, this.census.households[r.household - 1].unit)) return false;
    const spec = CAMPS[camp.kind], h = hash(r.id);
    if ((h % 1000) / 1000 < spec.stay) return true;
    const back = spec.back[0] * 60 + ((h >>> 10) % ((spec.back[1] - spec.back[0]) * 60 + 1));
    const out = spec.out[0] * 60 + ((h >>> 20) % ((spec.out[1] - spec.out[0]) * 60 + 1));
    return within(minutes, back, out);
  }

  /** Everyone living in the camps now. */
  residents(): Resident[] { return this.people.filter((r) => !r.deceased); }

  /** The camps' empty spots (a camp's lot and the spot's unit), the camps nearest (x, y) first. */
  freeSpots(x: number, y: number): { lot: number; unit: number }[] {
    const taken = new Set<string>();
    for (const r of this.census.residents) {
      const h = this.census.households[r.household - 1];
      if (!r.deceased && !r.moved && !h.gone && this.w.city.lots[h.lot].use === 'camp') taken.add(h.lot + ':' + h.unit);
    }
    const far = (c: Camp) => Math.hypot(c.mouth.x - x, c.mouth.y - y);
    return [...(this.w.city.camps ?? [])].sort((a, b) => far(a) - far(b))
      .flatMap((c) => c.spots.map((_, i) => ({ lot: c.lot, unit: i + 1 })).filter((s) => this.recovery.available(s.lot, s.unit) && !taken.has(s.lot + ':' + s.unit)));
  }

  /** Their place in camp. */
  spot(r: Resident): Camp['spots'][number] | undefined {
    const camp = this.campOf.get(r);
    return camp?.spots[this.census.households[r.household - 1].unit - 1];
  }

  /** Where they are at home: by day at their spot, facing the alley; at night lying down asleep
   *  (snapshot PF.lie: on their side, laid out toward their right), on the ground at their spot
   *  facing the alley (so along it, beside their shelter), or on their bed if their shelter is one
   *  (campBed: a mattress), facing across the mattress, so laid out along it however it lies. */
  rest(r: Resident): NonNullable<NonNullable<Ped['ai']>['post']> | undefined {
    const camp = this.campOf.get(r), spot = this.spot(r);
    if (!camp || !spot || !this.recovery.available(camp.lot, this.census.households[r.household - 1].unit)) return undefined;
    const night = within(this.w.gameMinutes, NIGHT[0], NIGHT[1]);
    const says = CAMPS[camp.kind].says;
    // The entrance and sleeping spot stay on the same clear leg when a tent changes.
    if (this.census.winterCamps && camp.props.some(p => p.igloo && p.spot === this.census.households[r.household - 1].unit - 1)) {
      return night ? { x: spot.x, y: spot.y, angle: spot.angle, doing: 'Bedded down by an igloo', pose: 'lie' }
        : { x: spot.x, y: spot.y, angle: spot.angle, doing: 'Sheltering by an igloo' };
    }
    if (!night) return { x: spot.x, y: spot.y, angle: spot.angle, doing: says.about };
    const bed = campBed(camp, spot);
    return bed ? { x: bed.x, y: bed.y, angle: bed.angle + Math.PI / 2, doing: says.bedded, pose: 'lie' }
      : { x: spot.x, y: spot.y, angle: spot.angle, doing: says.bedded, pose: 'lie' };
  }

  /** Twice a second: each one out in the street keeps their hours. */
  update(): void {
    this.recovery.update(this.campOf);
    const w = this.w, minutes = w.gameMinutes;
    for (const [p, state] of this.state) {
      const r = p.resident;
      if (w.peds.get(p.id) !== p || p.dead || !r || !this.campOf.has(r)) { this.state.delete(p); continue; }
      if (p.vehicle || p.down > 0 || (p.ai!.task !== 'wander' && p.ai!.task !== 'stand')) continue;
      const camp = this.campOf.get(r)!, spot = this.spot(r)!;
      // They set off home as long before their hour as the walk takes them (a slow walk, on the
      // game's clock): due home by the time they'd get there. Once on their way in the evening they
      // keep going (the walk's estimate shrinks faster than the clock runs as they near home);
      // only a morning straggler, nowhere near their hour back, turns out again.
      const walk = Math.min(LEAD_MAX, this.walk(p, camp, spot));
      const due = this.inCamp(r, minutes) || (state !== 'home' && state !== 'leaving' && this.inCamp(r, (minutes + walk) % 1440)) ||
        (state === 'returning' && this.inCamp(r, (minutes + LEAD_MAX) % 1440));
      if (due) {
        if (state === 'home') { if (p.ai!.post) p.ai!.post = this.rest(r)!; continue; }
        // The perimeter walk can put a resident just over a metre outside
        // the alley on its bordering sidewalk. Use the local walker there
        // too, instead of routing around the block back to the mouth.
        const atAlley = rectContains(camp.rect, p.body.x, p.body.y, 2);
        const there = Math.hypot(p.body.x - spot.x, p.body.y - spot.y) < 1.5;
        if (state === 'returning' && (p.arrivedAt === camp.lot || there)) this.settle(p, r);
        // Fleeing can put a commuter inside the alley past the original approach.
        // Resume from the closest waypoint instead of retracing the block to its entrance.
        else if (state === 'returning' && !(p.commute && atAlley)) {
          // Late and out of everyone's sight: they make the rest of the way home unseen, and are at
          // their spot when someone next comes by (keep).
          if (this.inCamp(r, minutes) && !npcObserved(w, p.body.x, p.body.y)) this.release(p);
        } else if (atAlley) {
          // Time to go back, still in the alley (or against its wall): along its way to their spot,
          // not out past it to the lot's street side and round.
          const way = wayIn(camp, spot);
          let from = 0;
          way.forEach((q, k) => { if (Math.hypot(q.x - p.body.x, q.y - p.body.y) < Math.hypot(way[from].x - p.body.x, way[from].y - p.body.y)) from = k; });
          delete p.commute;
          p.ai!.post = { x: spot.x, y: spot.y, angle: spot.angle, doing: CAMPS[camp.kind].says.returning, via: way.slice(from) };
          setTask(p, 'stand');
          this.state.set(p, 'returning');
        } else {
          // Time to go back: down the streets to the camp's alley, and along its way to their spot.
          p.ai!.post = null;
          p.commute = { ...footDestination(w, camp.lot), via: wayIn(camp, spot), entrance: { x: spot.x, y: spot.y } };
          p.arrivedAt = undefined;
          setTask(p, 'wander');
          this.state.set(p, 'returning');
        }
        continue;
      }
      // Back early (a walk's worth before their hour): they stay.
      if (state === 'home' && this.inCamp(r, (minutes + LEAD_MAX) % 1440)) continue;
      if (state === 'home') {
        // Out for the day: up the alley's way to the street first.
        p.ai!.post = { x: camp.mouth.x, y: camp.mouth.y, angle: 0, doing: CAMPS[camp.kind].says.leaving, via: [spot, ...wayIn(camp, spot).reverse()] };
        setTask(p, 'stand');
        this.state.set(p, 'leaving');
      } else if (state === 'returning' || (state === 'leaving' && Math.hypot(p.body.x - camp.mouth.x, p.body.y - camp.mouth.y) < 1.5)) {
        delete p.commute;
        p.ai!.post = null;
        setTask(p, 'wander');
        this.offAlong(p, camp);
        this.state.set(p, 'out');
      }
    }
  }

  /** How long (game minutes) their walk home takes from where they are: to the alley's mouth by
   *  the streets (a little longer than straight), then along it to their spot. */
  private walk(p: Ped, camp: Camp, spot: { x: number; y: number }): number {
    const m = camp.mouth, d = Math.hypot(p.body.x - m.x, p.body.y - m.y) * ROUTE + Math.hypot(m.x - spot.x, m.y - spot.y);
    return d / Math.max(0.3, p.spec.walkSpeed) * RULES.gameMinutesPerSecond;
  }

  /** Out of the alley's mouth, off along the cross street's sidewalk: onto a block beside the line
   *  and round it the way that leads away from the alley (not back down it, through the camp). */
  private offAlong(p: Ped, camp: Camp): void {
    const w = this.w, r = w.city.railway, ai = p.ai!;
    if (!r) { ai.block = -1; return; }
    const v = r.axis === 'v', m = camp.mouth, sides = [1, -1];
    if (hash(p.id) & 1) sides.reverse();
    for (const side of sides) {
      const off = r.width / 2 + 4;
      const b = w.map.blockAt(m.x + (v ? side * off : 0), m.y + (v ? 0 : side * off));
      if (!b) continue;
      const q = b.rect, corners = [[q.x0, q.y0], [q.x1, q.y0], [q.x1, q.y1], [q.x0, q.y1]];
      const across = (c: number[]) => Math.abs((v ? c[0] : c[1]) - r.pos);
      let near = 0;
      corners.forEach((c, k) => { if (Math.hypot(c[0] - m.x, c[1] - m.y) < Math.hypot(corners[near][0] - m.x, corners[near][1] - m.y)) near = k; });
      ai.block = b.id;
      ai.corner = near;
      // Round the block the way whose next corner is farther from the line: along the cross street.
      ai.cdir = across(corners[(near + 1) % 4]) > across(corners[(near + 3) % 4]) ? 1 : -1;
      return;
    }
    ai.block = -1;
  }

  /** Off the street, unseen: they're home (keep puts them at their spot when they're due). */
  private release(p: Ped): void {
    this.state.delete(p);
    if (p.resident) this.away.add(p.resident);
    this.pool.checkpoint(p);
    removePed(this.w, p);
  }

  /** Home at their spot: posted there. */
  private settle(p: Ped, r: Resident): void {
    delete p.commute;
    p.arrivedAt = undefined;
    delete r.occupiedLot;
    p.ai!.post = this.rest(r)!;
    setTask(p, 'stand');
    this.state.set(p, 'home');
  }

  /** Called with each player's street position as the population ticks: the camps near them are
   *  lived in, and their streets get the camp people who're out. */
  keep(x: number, y: number): void {
    const w = this.w, minutes = w.gameMinutes;
    if (w.peds.size >= RULES.pedCap) return;
    for (const camp of w.city.camps ?? []) {
      const cx = (camp.rect.x0 + camp.rect.x1) / 2, cy = (camp.rect.y0 + camp.rect.y1) / 2;
      if (Math.hypot(cx - x, cy - y) > RULES.spawnRadius[1]) continue;
      for (const r of this.people) {
        if (this.campOf.get(r) !== camp || r.deceased || this.pool.live(r) || !this.inCamp(r, minutes)) continue;
        const spot = this.spot(r);
        if (!spot || w.statics.resolveCircle({ x: spot.x, y: spot.y }, 0.4)) continue;
        // On their way home out of sight, with someone near enough to see the spot: they come in
        // from the street, down the alley to it.
        const late = this.away.delete(r);
        if (late && w.nearestPlayerDist2(spot.x, spot.y) < SEEN * SEEN && inSight(w, spot.x, spot.y)) {
          const p = this.bring(r, camp.mouth.x, camp.mouth.y, spot.angle);
          p.ai!.post = { x: spot.x, y: spot.y, angle: spot.angle, doing: CAMPS[camp.kind].says.returning, via: wayIn(camp, spot) };
          setTask(p, 'stand');
          this.state.set(p, 'returning');
        } else { const at = this.rest(r)!; this.settle(this.bring(r, at.x, at.y, at.angle), r); }
      }
    }
    this.drift(x, y, minutes);
  }

  /** A zone's count of bums about a player by day: those of the camps nearby who're out. */
  private drift(x: number, y: number, minutes: number): void {
    const w = this.w, zi = w.map.zoneAt(x, y);
    const want = zi >= 0 ? ZONES[zi].drifters : undefined;
    for (const d of want ?? []) {
      const arch = pedIndex(d.id);
      let have = 0;
      w.pedsNear(x, y, RANGE, (p) => { if (p.arch === arch && !p.dead && !p.player) have++; });
      if (have >= d.count) continue;
      const free = this.people.filter((r) => !r.deceased && (r.archetype ? pedIndex(r.archetype) : arch) === arch && !this.pool.live(r) &&
        !this.inCamp(r, minutes) && !this.inCamp(r, (minutes + LEAD_MAX) % 1440) && this.near(r, x, y));
      if (!free.length) continue;
      const s = pedSpawn(w, x, y, RULES.spawnRadius[0], RULES.spawnRadius[1]);
      if (!s) return;
      const p = this.bring(w.rng.pick(free), s.spot.x, s.spot.y, s.spot.angle);
      p.ai!.block = s.block.id;
      if (w.rng.chance(LOITER)) {
        p.ai!.post = { x: p.body.x, y: p.body.y, angle: s.spot.angle };
        setTask(p, 'stand');
      } else {
        setTask(p, 'wander');
        p.ai!.corner = Math.floor(w.rng.next() * 4);
      }
      this.state.set(p, 'out');
      return; // one a tick is plenty
    }
  }

  /** Whether any camp is near enough (x, y) for its people to be about there by day (where none
   *  is, the zone's bums are people of nowhere: systems/drifters.ts). */
  reaches(x: number, y: number): boolean {
    return (this.w.city.camps ?? []).some((c) => Math.hypot(c.mouth.x - x, c.mouth.y - y) < REACH);
  }

  private near(r: Resident, x: number, y: number): boolean {
    const m = this.campOf.get(r)!.mouth;
    return Math.hypot(m.x - x, m.y - y) < REACH;
  }

  /** Someone from a camp, in the street at (x, y). */
  private bring(r: Resident, x: number, y: number, angle: number): Ped {
    const p = spawnPed(this.w, pedIndex(r.archetype ?? professionOf(r)!.arch), x, y, angle);
    this.pool.bind(r, p);
    return p;
  }
}
