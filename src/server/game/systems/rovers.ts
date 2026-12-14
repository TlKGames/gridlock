// Sidewalk delivery robots (packs ServiceSpec `rovers`: a ped archetype with a `rover` look, behavior
// 'rover'). Out on the sidewalks round every player, each runs orders: it rolls to a place it
// collects from (the depot, a diner, a corner shop: `from`), waits at the door while it's loaded,
// then takes the order on to a door with no trade of its own and waits while it's taken out. It
// goes the way anyone walking would (ai/commute.ts: along the sidewalk, over at the crossings when
// it's safe, down the curb cuts). With nowhere to collect from near, it's loaded off the van.
// Kept topped up out of sight one at a time, like a camp's people out for the day (game/campLife.ts); the usual
// despawn takes them away once nobody can see them. Names, moods and lines: systems/roverTalk.ts.
import { dist } from '../../../shared/math';
import { pedIndex, PEDS, RULES, SERVICES, UNIVERSE, ZONES, itemIndex } from '../../../shared/packs';
import type { ServiceSpec } from '../../../shared/packs/types';
import { type City, DIR_VEC, type Lot } from '../../../shared/world/cityTypes';
import { frontStep } from '../../../shared/world/frontDoor';
import type { BehaviourDef } from '../ai/behaviours';
import { footDestination, interruptCommute } from '../ai/commute';
import { setTask } from '../ai/tasks';
import type { Ped } from '../entities';
import { spawnPed } from '../factory';
import type { World } from '../world';
import { workplaceTags } from '../professions';
import { isAwake, maybeWake, think, unitOf } from './roverMinds';
import { christen, doorLine, roverSays } from './roverTalk';
import { robbed, unitHurt, watchTipped } from './roverTrouble';
import { PK } from '../../../shared/protocol';
import { addHeat } from './wanted';
import { pedSpawn } from './spawnPoints';

/** How far off the next door is (m); how near a shot or a crash sends one off (m). They're counted
 *  out to where the despawn takes them (RULES.despawnRadius). */
const TRIP: [number, number] = [40, 160], SPOOK = 22;
/** How far off one with a player's order sets out from (m): out of sight, not too long a wait. */
const ERRAND: [number, number] = [60, 110];

type Fleet = NonNullable<ServiceSpec['rovers']> & { arch: number };

/** A robot's order: what it's on its way to do (collect or drop), at which lot, what it's carrying,
 *  and till when it's waiting at the door it's at; the blows its lid's taken, and whether it's been
 *  broken open (it takes no more orders then, just rolls round) and by whom (their ped). `for`: a
 *  player's order it's bringing them (systems/roverOrders.ts steers it then). */
interface Round { fleet: Fleet; leg: 'pickup' | 'drop'; lot?: number; cargo?: string; until?: number; hits?: number; open?: boolean; openedBy?: number; for?: number }
const rounds = new WeakMap<Ped, Round>();

/** The fleets the packs run: the robot's archetype, how many round each player, the wait at a door,
 *  where they collect. */
let fleetList: Fleet[] | undefined;
const fleets = (): Fleet[] => (fleetList ??= SERVICES.flatMap((s) => (s.rovers ? [{ ...s.rovers, arch: pedIndex(s.rovers.ped) }] : [])));

export function onRoute(p: Ped): boolean {
  const r = rounds.get(p);
  return !!r && !r.open && r.for === undefined && !p.dead && !p.down && !p.vehicle && !p.persistent;
}
const roundOf = (p: Ped): Round | undefined => {
  let r = rounds.get(p);
  if (!r) {
    const fleet = fleets().find((f) => f.arch === p.arch);
    if (fleet) rounds.set(p, (r = { fleet, leg: 'pickup' }));
  }
  return r;
};

export function outsideRoverArea(w: World, x: number, y: number): boolean {
  return !!ZONES[w.map.zoneAt(x, y)]?.rural;
}

const doorsOf = new WeakMap<City, Lot[]>();
/** Every front door on a street: where a robot collects or drops. */
export function doors(city: City): Lot[] {
  let list = doorsOf.get(city);
  if (!list) {
    list = city.lots.filter((l) => l.building && !ZONES[l.zone]?.rural && l.front >= 0 && !l.building.obb && l.building.kind !== 'hangar');
    doorsOf.set(city, list);
  }
  return list;
}

/** Where it waits at a lot's door: on the step (its door's, if it has one off the middle). */
export function stepOf(lot: Lot): { x: number; y: number } {
  if (!lot.door) return frontStep(lot);
  const [dx, dy] = DIR_VEC[lot.front as 0 | 1 | 2 | 3];
  return { x: lot.door.x + dx * 0.9, y: lot.door.y + dy * 0.9 };
}

// A robot can reach at most one cell away. Expand each door into those
// cells once in lot order so seeded choices and nearest-door ties stay stable.
type DoorStep = { lot: Lot; x: number; y: number };
const doorCells = new WeakMap<City, Map<string, DoorStep[]>>();
const noDoors: readonly DoorStep[] = [];
function indexDoors(city: City) {
  const size = TRIP[1], cells = new Map<string, DoorStep[]>();
  for (const lot of doors(city)) {
    const step = { lot, ...stepOf(lot) };
    const cx = Math.floor(step.x / size), cy = Math.floor(step.y / size);
    for (let j = cy - 1; j <= cy + 1; j++) for (let i = cx - 1; i <= cx + 1; i++) {
      const key = i + ',' + j;
      const list = cells.get(key);
      if (list) list.push(step);
      else cells.set(key, [step]);
    }
  }
  doorCells.set(city, cells);
  return cells;
}

/** Candidates within one cell of the caller. Apply the exact delivery radius afterwards. */
export function nearbyDoors(city: City, x: number, y: number): readonly DoorStep[] {
  const cells = doorCells.get(city) ?? indexDoors(city);
  return cells.get(Math.floor(x / TRIP[1]) + ',' + Math.floor(y / TRIP[1])) ?? noDoors;
}

const firmTags = new WeakMap<City, Map<number, string[]>>();
/** The census's firms (a restaurant, a print shop), by lot, so a fleet can collect from one. */
export function noteFirms(city: City, firms: { lot: number; spec: string }[]): void {
  const byLot = new Map<number, string[]>();
  for (const f of firms) byLot.set(f.lot, [...(byLot.get(f.lot) ?? []), 'firm:' + f.spec]);
  firmTags.set(city, byLot);
  pickups.delete(city);
  // Prepare both indexes with the census, before the first live delivery.
  if (fleets().length && !doorCells.has(city)) indexDoors(city);
  for (const fleet of fleets()) pickupsOf(city, fleet);
}

const pickups = new WeakMap<City, Map<Fleet, Map<number, string>>>();
/** The doors a fleet collects from, and what it's given at each. */
function pickupsOf(city: City, f: Fleet): Map<number, string> {
  let byFleet = pickups.get(city);
  if (!byFleet) pickups.set(city, (byFleet = new Map()));
  let at = byFleet.get(f);
  if (!at) {
    at = new Map();
    for (const l of doors(city)) {
      const tags = [...workplaceTags(city, l.id).place, ...(firmTags.get(city)?.get(l.id) ?? [])];
      const cargo = f.from.find((s) => tags.includes(s.at))?.cargo;
      if (cargo) at.set(l.id, cargo);
    }
    byFleet.set(f, at);
  }
  return at;
}

/** What a lot gives a fleet's robots to carry, if it's a place they collect from. */
const cargoAt = (city: City, f: Fleet, lot: Lot): string | undefined => pickupsOf(city, f).get(lot.id);

/** A door in reach of it, for this leg: somewhere it collects from, or a door with no trade. */
function doorFor(w: World, p: Ped, r: Round): Lot | undefined {
  const from = pickupsOf(w.city, r.fleet);
  const near: Lot[] = [];
  for (const { lot, x, y } of nearbyDoors(w.city, p.body.x, p.body.y)) {
    if (r.leg === 'pickup' ? !from.has(lot.id) : lot.service !== undefined || from.has(lot.id)) continue;
    const d = dist(x, y, p.body.x, p.body.y);
    if (d >= TRIP[0] && d <= TRIP[1]) near.push(lot);
  }
  return near.length ? w.rng.pick(near) : undefined;
}

/** Off along this leg: to the order's door if it has one, else a new one (nowhere to collect from
 *  near, it's loaded off the van and goes straight to a drop); none at all, round the block. */
function go(w: World, p: Ped): void {
  const r = roundOf(p);
  if (!r || r.for !== undefined) return;
  if (r.lot === undefined && !r.open) {
    let lot = doorFor(w, p, r);
    if (!lot && r.leg === 'pickup') {
      r.leg = 'drop';
      r.cargo = r.fleet.from[0]?.cargo;
      lot = doorFor(w, p, r);
    }
    r.lot = lot?.id;
  }
  interruptCommute(p);
  delete p.commute;
  if (r.lot !== undefined) p.commute = { ...footDestination(w, r.lot), entrance: stepOf(w.city.lots[r.lot]), indoors: false };
  else p.ai!.corner = Math.floor(w.rng.next() * 4);
  setTask(p, 'wander');
}

/** At the door: loaded, or the order taken out; it waits there `dwell` seconds facing it. */
function arrive(w: World, p: Ped, r: Round): void {
  const lot = w.city.lots[r.lot!], [dx, dy] = DIR_VEC[lot.front as 0 | 1 | 2 | 3];
  const stop = r.leg;
  if (stop === 'pickup') { r.cargo = cargoAt(w.city, r.fleet, lot); r.leg = 'drop'; }
  else { delete r.cargo; r.leg = 'pickup'; }
  delete r.lot;
  p.ai!.post = { x: p.body.x, y: p.body.y, angle: Math.atan2(-dy, -dx), doing: stop === 'pickup' ? 'Picking up an order' : 'Making a delivery' };
  setTask(p, 'stand');
  r.until = w.time + r.fleet.dwell;
  doorLine(w, p, stop);
}

/** What a robot has in its lid, if anything. */
export const roverCargo = (p: Ped): string | undefined => rounds.get(p)?.cargo;

/** Called with each player's street position as the population ticks: one more robot out of sight
 *  if there are fewer than the fleet keeps round them. */
export function keepRovers(w: World, x: number, y: number): void {
  if (outsideRoverArea(w, x, y)) return;
  if (w.peds.size >= RULES.pedCap) return;
  for (const f of fleets()) {
    let have = 0;
    w.pedsNear(x, y, RULES.despawnRadius, (p) => { if ((p.arch === f.arch || rounds.get(p)?.fleet === f) && !p.dead) have++; });
    if (have >= f.near) continue;
    const p = launch(w, f, x, y);
    if (p) maybeWake(w, p);
    return; // one a tick is plenty
  }
}

/** One of a fleet's robots out of sight of (x, y), named and off on its first order. */
function launch(w: World, f: Fleet, x: number, y: number, unique = false): Ped | undefined {
  if (outsideRoverArea(w, x, y)) return undefined;
  const s = pedSpawn(w, x, y, RULES.spawnRadius[0], RULES.spawnRadius[1]);
  if (!s || outsideRoverArea(w, s.spot.x, s.spot.y)) return undefined;
  const story = UNIVERSE.salvageStory;
  let arch = f.arch;
  if (story && PEDS[f.arch].id === story.courier) {
    if (unique) arch = pedIndex(story.unit);
    else if (w.salvage && w.rng.chance(0.38)) arch = pedIndex(story.replacement);
    else if (w.salvage?.phase === 'awake' && w.salvage.deliveries && w.rng.chance(0.5)) {
      arch = pedIndex(w.rng.pick(story.helpers.slice(0, w.salvage.deliveries)));
    }
  }
  const p = spawnPed(w, arch, s.spot.x, s.spot.y, s.spot.angle);
  christen(w, p);
  p.ai!.block = s.block.id;
  rounds.set(p, { fleet: f, leg: 'pickup' });
  go(w, p);
  return p;
}

/** A robot of the fleet that takes orders (`rovers.shop`), out of sight of (x, y), with `cargo` in
 *  its lid for player `pid` (systems/roverOrders.ts takes it from there). */
export function launchErrand(w: World, x: number, y: number, cargo: string, pid: number): Ped | undefined {
  if (outsideRoverArea(w, x, y)) return undefined;
  const f = fleets().find((k) => k.shop);
  if (!f || w.peds.size >= RULES.pedCap) return undefined;
  let s;
  for (let k = 0; k < 7; k++) {
    s = pedSpawn(w, x, y, ERRAND[0], ERRAND[1]);
    if (s && !outsideRoverArea(w, s.spot.x, s.spot.y)) break;
    s = undefined;
  }
  if (!s) return undefined;
  const p = spawnPed(w, f.arch, s.spot.x, s.spot.y, s.spot.angle);
  christen(w, p);
  maybeWake(w, p);
  p.ai!.block = s.block.id;
  rounds.set(p, { fleet: f, leg: 'drop', cargo, for: pid });
  // Kept while it's on the errand, however far it is from anyone (whoever ordered may have come
  // back to life across town): endErrand lets it go again.
  p.persistent = true;
  return p;
}

/** Its errand's done (handed over) or off: back to its rounds, after a moment where it is. */
export function endErrand(w: World, p: Ped): void {
  const r = roundOf(p);
  if (!r) return;
  delete r.for; delete r.cargo; delete r.lot;
  p.persistent = false;
  r.leg = 'pickup';
  r.until = w.time + r.fleet.dwell / 2;
  interruptCommute(p);
  delete p.commute;
  p.ai!.post = { x: p.body.x, y: p.body.y, angle: p.body.angle, doing: 'Making a delivery' };
  setTask(p, 'stand');
}

/** A robot of the fleet whose robots wake up (`rover.awake`), out of sight of (x, y): the unit. */
export function launchAwake(w: World, x: number, y: number): Ped | undefined {
  const f = fleets().find((k) => PEDS[k.arch].rover?.awake);
  return f && w.peds.size < RULES.pedCap ? launch(w, f, x, y, true) : undefined;
}

/** Each population tick: robots reaching a door stop there, and those done waiting set off again. */
const stumbled = new WeakMap<Ped, number>();
function clumsy(w: World, p: Ped, r: Round) {
  if (p.spec.rover?.style !== 'dome' || p.down || r.for !== undefined || p.ai?.task !== 'wander') return;
  const { x, y } = p.body;
  for (const pl of w.players.values()) {
    const t = w.peds.get(pl.pid);
    if (!t || t.dead || !t.vehicle) continue;
    const v = w.vehicles.get(t.vehicle);
    if (v && dist(v.body.x, v.body.y, x, y) < 8 && w.time >= (stumbled.get(p) ?? 0) && !pl.wanted && w.registry.hot(t, v)) {
      addHeat(pl, p.spec.rover.report);
      stumbled.set(p, w.time + 45);
      roverSays(w, p, 'chat', pl);
    }
  }
  if (w.time < (stumbled.get(p) ?? 0) || !w.map.onRoad(x, y) || !w.rng.chance(0.025)) return;
  p.down = 5;
  stumbled.set(p, w.time + 60);
  if (r.cargo) {
    const id = w.id();
    w.pickups.set(id, { id, kind: 'pickup', type: PK.item, x, y, value: 1, weapon: itemIndex(r.cargo), life: 120 });
    delete r.cargo;
  }
}

export function runRovers(w: World): void {
  for (const p of w.peds.values()) {
    if (p.spec.behaviour !== 'rover' || p.dead || !p.ai || p.vehicle) continue;
    const round = rounds.get(p);
    if (round) clumsy(w, p, round);
    watchTipped(w, p);
    if (p.spec.rover?.style === 'tracked' && unitOf(w).following) continue;
    if (p.down > 0 || (isAwake(p) && think(w, p))) continue;
    const r = roundOf(p);
    if (!r || r.for !== undefined) continue;
    const ai = p.ai;
    if (ai.task === 'wander' && r.lot !== undefined && p.commute && p.arrivedAt === r.lot) arrive(w, p, r);
    else if (ai.task === 'stand' && (r.until === undefined || w.time >= r.until)) {
      delete r.until;
      go(w, p);
    }
  }
}

/** A blow or a shot from `a`: enough of them (or one that wrecks it) and the lid gives. */
function struck(w: World, p: Ped, a: Ped): void {
  const r = roundOf(p);
  if (!r || r.open) return;
  r.hits = (r.hits ?? 0) + 1;
  if (r.hits < p.spec.rover!.lidHits && p.hp > 0) return;
  r.open = true;
  r.openedBy = a.id;
  const cargo = r.cargo;
  delete r.cargo; delete r.lot; delete r.until;
  if (cargo) robbed(w, p, a, cargo);
}

/** Its lid's been broken open (snapshot PF.open). */
export const roverOpen = (p: Ped): boolean => !!rounds.get(p)?.open;
/** Whose blow broke its lid (their ped), if it's been broken. */
export const roverOpenedBy = (p: Ped): number | undefined => rounds.get(p)?.openedBy;

/** A robot's ways: on with its order whenever it's nothing else to do (after a chat, say); anyone
 *  going for it or a shot nearby and it makes off. */
export const roverBehaviour: BehaviourDef = {
  idle: (w, p) => { const r = roundOf(p); if (r) delete r.until; go(w, p); },
  perceive: () => {},
  attacked: (w, p, a) => {
    struck(w, p, a);
    unitHurt(w, p, a);
    if (!p.vehicle && !p.dead) setTask(p, 'flee', a.id, a.body.x, a.body.y);
  },
  noise: (w, p, x, y, _s, lethal) => {
    const task = p.ai!.task;
    if (lethal && task !== 'flee' && dist(p.body.x, p.body.y, x, y) < SPOOK) setTask(p, 'flee', 0, x, y);
  },
};
