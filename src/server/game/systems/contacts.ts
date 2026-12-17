import { stepThrown, throwPed } from '../../../shared/sim/pedImpact';
import { sameCell } from '../spatial';
import { drivePath, firstImpact } from './pedestrianSweep';
// Dynamic contacts: vehicle-vehicle, vehicle-ped and ped-ped.
import { clamp } from '../../../shared/math';
import { contactBox } from '../ai/freightClearance';
import { RULES } from '../../../shared/packs';
import { flies, floats } from '../../../shared/sim/kinds';
import { materialOf } from '../../../shared/materials';
import { FX } from '../../../shared/protocol';
import { pedTop } from '../../../shared/sim/aimRay';
import { DT, PED_RADIUS } from '../../../shared/sim/physics';
import { exposed } from '../../../shared/sim/truckBed';
import { obbVsCircle } from '../../../shared/world/collision';
import { finishContact, bump, bumpMasses, GROUND_CRASH_PULSE, movingVehicleContact, rollingContact, type Hit, vehicleContact } from '../../../shared/sim/dynamic';
import { sweptVehicleContact } from '../../../shared/sim/sweptContact';
import { tunedSpec } from '../../../shared/sim/tuning';
import { damagePed, damageVehicle, protectedPlayer } from '../combat/damage';
import type { Ped, Vehicle } from '../entities';
import type { World } from '../world';
import { untouchable } from '../../../shared/kids';


const flying = (v: Vehicle) => flies(v.spec) && v.body.alt > 2;
/** Boats only meet boats (and swimmers): a boat passing under a bridge never touches the cars on it. */
const afloat = (v: Vehicle) => floats(v.spec);

/** A single physical crash can apply impulses across several fixed ticks.
 * Keep the resulting damage/sparks/occupant injury as one event, rather
 * than charging the full original closing speed on every pulse step.
 * Weak keys are released when vehicles despawn. */
const recentCrash = new WeakMap<Vehicle, WeakMap<Vehicle, number>>();


export function resolveContacts(w: World): void {
  // Spatial queries run synchronously. Share the three visitors for this pass
  // instead of allocating closures and captured locals for every actor.
  let a: Vehicle, A: Vehicle['body'], floor: number, roof: number, elevationReady = false;
  // Most ticks have no car contacts: only allocate/revisit a local cluster
  // when an actual overlapping pair was resolved.
  const touched: Vehicle[] = [], touchedIds = new Set<number>(), handled = new Set<string>();
  // Gather the initial impulses before changing anybody's velocity. Sort
  // once by IDs so a vehicle map's iteration order cannot decide which
  // crash in a simultaneous pileup happens first.
  const initialHits: { a: Vehicle; b: Vehicle; h: Hit; remaining: number }[] = [];
  const touch = (v: Vehicle) => { if (!touchedIds.has(v.id)) { touchedIds.add(v.id); touched.push(v); } };
  let hl: number, hw: number, pedestrianReach: number, c: number, s: number;
  const carContact = (b: Vehicle) => {
    if ((b.towedBy && !b.liftedEnd) || b.towedBy === a.id || a.towedBy === b.id || b.id <= a.id || flying(a) !== flying(b) || afloat(a) !== afloat(b)) return;
    // A cell can be 16 m wide. Reject distant pairs before looking up
    // elevations and allocating contact boxes. Keep inset cab geometry exact.
    if (!a.spec.fifthWheel && !b.spec.fifthWheel) {
      const limit = hl + hw + b.spec.length / 2 + b.spec.width / 2;
      if (Math.abs(A.x - b.body.x) > limit || Math.abs(A.y - b.body.y) > limit) return;
    }
    // Do not sample terrain for every vehicle on a no-contact tick. Only
    // near-enough candidates need the first car's elevation.
    if (!elevationReady) {
      floor = w.statics.groundAt(A.x, A.y) + A.alt;
      roof = floor + a.spec.height;
      elevationReady = true;
    }
    const otherFloor = w.statics.groundAt(b.body.x, b.body.y) + b.body.alt;
    if (otherFloor >= roof || floor >= otherFloor + b.spec.height) return;
    const endA = contactBox(a, b), endB = contactBox(b, a);
    const h = movingVehicleContact(endA, endB, A.vx, A.vy, b.body.vx, b.body.vy);
    if (h) {
      let contact = h, remaining = 0;
      // SAT can select the far side when a fast car ends deeply inside
      // another. Prefer the first face crossed this tick, but never rewind
      // a car already moved by a different impact in this same pass.
      const startA = w.vehicleStarts?.get(a), startB = w.vehicleStarts?.get(b);
      if (!touchedIds.has(a.id) && !touchedIds.has(b.id) &&
          startA?.time === w.time && startB?.time === w.time) {
        const dxA = A.x - startA.x, dyA = A.y - startA.y;
        const dxB = b.body.x - startB.x, dyB = b.body.y - startB.y;
        const motion = Math.hypot(dxA - dxB, dyA - dyB);
        if (motion > .25 && Math.hypot(dxA, dyA) <= 12 && Math.hypot(dxB, dyB) <= 12) {
          const fromA = contactBox(a, b, startA), fromB = contactBox(b, a, startB);
          const first = sweptVehicleContact(endA, fromA.x, fromA.y, endB, fromB.x, fromB.y);
          if (first) {
            const t = Math.max(0, first.t - 1e-4);
            remaining = (1-t)*DT;
            A.x = startA.x + dxA * t; A.y = startA.y + dyA * t;
            b.body.x = startB.x + dxB * t; b.body.y = startB.y + dyB * t;
            contact = { nx: first.nx, ny: first.ny, depth: .002 };
          }
        }
      }
      handled.add(`${a.id}:${b.id}`);
      touch(a); touch(b);
      // Apply collision momentum now, but defer all positional corrections
      // to the simultaneous contact-island relaxation below.
      initialHits.push({ a, b, remaining, h: { ...contact, depth: 0 } });
    }
  };
  let orientationReady = false;
  let path: ReturnType<typeof drivePath>;
  const pedestrianContact = (p: Ped) => {
    if (p.body.tumble !== undefined || p.vehicle || p.jumpT > 0) return; // hopping peds clear the car
    if (Math.abs(p.body.x - A.x) > pedestrianReach || Math.abs(p.body.y - A.y) > pedestrianReach) return;
    if (!orientationReady) {
      c = Math.cos(A.angle);
      s = Math.sin(A.angle);
      orientationReady = true;
    }
    const circle = { x: p.body.x, y: p.body.y, r: PED_RADIUS };
    const overlap = obbVsCircle(A.x, A.y, c, s, hl, hw, circle);
    const entry = path && !p.dead ? firstImpact(path, hl, hw, circle) : undefined;
    const h = entry ?? overlap;
    if (!h) return;
    if (!elevationReady) {
      floor = w.statics.groundAt(A.x, A.y) + A.alt;
      roof = floor + a.spec.height;
      elevationReady = true;
    }
    const foot = w.statics.groundAt(p.body.x, p.body.y) + p.body.alt;
    if (foot >= roof || foot + pedTop(p.down > 0 || p.dead) <= floor) return;
    if (afloat(a) !== w.map.isWater(p.body.x, p.body.y)) return;
    // h pushes the vehicle; the ped goes the other way. Only the car's own speed toward the
    // ped counts: running into a parked car must not floor you.
    const vx = entry?.vx ?? A.vx, vy = entry?.vy ?? A.vy;
    const rel = vx * -h.nx + vy * -h.ny;
    const swept = entry && entry.remaining>0 && !untouchable(p.spec) && rel>(p.player ? 7 : 5);
    // A swept strike starts at the incoming face. Separating at the end
    // pose as well would move the victim twice, sometimes behind the car.
    if (overlap && !swept) { p.body.x -= overlap.nx * overlap.depth; p.body.y -= overlap.ny * overlap.depth; }
    if (p.dead) return;
    // A kid is brushed aside, never run down, and the car doesn't feel it (docs/SPRINT.md 24).
    if (untouchable(p.spec)) { p.body.vx -= h.nx * 2; p.body.vy -= h.ny * 2; return; }
    if (rel > (p.player ? 7 : 5)) {
      const driver = a.seats[0];
      if (protectedPlayer(w, p, driver)) return;
      throwPed(p.body,a.spec,vx,vy,-h.nx,-h.ny,A);
      if (swept) stepThrown(p.body,DT*entry.remaining,w.statics);
      p.down = Math.max(p.down, 1.2);
      damagePed(w, p, rel * rel * 0.32 * clamp(a.spec.mass / 1400, 0.4, 3), driver, { vehicle: true });
    } else {
      p.body.vx -= h.nx * 1.5; p.body.vy -= h.ny * 1.5;
    }
  };
  for (a of w.vehicles.values()) {
    if (a.towedBy && !a.liftedEnd) continue;
    A = a.body;
    elevationReady = false;
    hl = a.spec.length / 2;
    hw = a.spec.width / 2;
    const reach = hl + 7;
    w.vehHash.query(A.x, A.y, reach, carContact);
  }
  initialHits.sort((x, y) => x.a.id - y.a.id || x.b.id - y.b.id);
  for (const hit of initialHits) {
    vehicleHit(w, hit.a, hit.b, hit.h);
    finishPair(w,hit.a,hit.b,hit.remaining);
  }
  // A fast car can enter and leave another vehicle's footprint between
  // ticks. Static SAT sees no overlap at the end, so use continuous SAT only
  // for moving pairs that the ordinary pass did not touch. This is a narrow
  // second pass: parked traffic still takes the original inexpensive route.
  const starts = w.vehicleStarts;
  if (starts) {
    let longest = 0;
    for (const v of w.vehicles.values()) {
      const st = starts.get(v);
      if (!st || st.time !== w.time) continue;
      if (v.body.x === st.x && v.body.y === st.y) continue;
      const travel = Math.hypot(v.body.x - st.x, v.body.y - st.y);
      if (travel < 12) longest = Math.max(longest, travel);
    }
    if (longest > .25) {
      const checked = new Set<string>();
      // Spatial queries are synchronous. Keep the moving pair visitor
      // for this pass instead of capturing each vehicle's start pose anew.
      let source: Vehicle, start: Pick<Vehicle['body'], 'x' | 'y' | 'angle'>;
      let sx: number, sy: number, midX: number, midY: number;
      const checkSweep = (other: Vehicle) => {
        if (other.id === source.id || touchedIds.has(other.id)) return;
        if ((other.towedBy && !other.liftedEnd) || source.towedBy === other.id ||
            other.towedBy === source.id || flying(source) !== flying(other) ||
            afloat(source) !== afloat(other)) return;
        const begin = starts.get(other);
        if (!begin || begin.time !== w.time) return;
        const ox = other.body.x - begin.x, oy = other.body.y - begin.y;
        const otherTravel = Math.hypot(ox, oy);
        if (otherTravel > 12) return; // teleport, recovery placement or scripted jump
        // Cheap swept-center rejection before terrain sampling and oriented
        // contact boxes. This pass is only for pairs close enough to cross.
        const span = (source.spec.length + source.spec.width +
                      other.spec.length + other.spec.width) / 2;
        if (Math.abs(midX - (other.body.x + begin.x) / 2) > span + (Math.abs(sx) + Math.abs(ox)) / 2 ||
            Math.abs(midY - (other.body.y + begin.y) / 2) > span + (Math.abs(sy) + Math.abs(oy)) / 2) return;
        const key = source.id < other.id ? `${source.id}:${other.id}` : `${other.id}:${source.id}`;
        if (checked.has(key) || handled.has(key)) return;
        checked.add(key);
        const za = w.statics.groundAt(source.body.x, source.body.y) + source.body.alt;
        const zb = w.statics.groundAt(other.body.x, other.body.y) + other.body.alt;
        if (za >= zb + other.spec.height || zb >= za + source.spec.height) return;
        const endA = contactBox(source, other), endB = contactBox(other, source);
        // Normal ending overlaps are already handled by the contact pass or
        // its chain solver. Only rewind an actual *missed* swept contact.
        if (vehicleContact(endA, endB)) return;
        const startA = contactBox(source, other, start);
        const startB = contactBox(other, source, begin);
        const hit = sweptVehicleContact(endA, startA.x, startA.y, endB, startB.x, startB.y);
        if (!hit) return;
        // Return both bodies to the first collision (rather than allowing
        // one to teleport through), then apply the usual weight-dependent
        // collision impulse/damage and let the chain solver finish the pile.
        const t = Math.max(0, hit.t - 1e-4);
        source.body.x = start.x + sx * t; source.body.y = start.y + sy * t;
        other.body.x = begin.x + (other.body.x - begin.x) * t;
        other.body.y = begin.y + (other.body.y - begin.y) * t;
        handled.add(key);
        touch(source); touch(other);
        vehicleHit(w, source, other, { nx: hit.nx, ny: hit.ny, depth: 0 });
        finishPair(w,source,other,(1-t)*DT);
      };
      for (source of w.vehicles.values()) {
        const pose = starts.get(source);
        if (!pose || pose.time !== w.time || source.towedBy && !source.liftedEnd) continue;
        start = pose;
        sx = source.body.x - start.x; sy = source.body.y - start.y;
        if (!sx && !sy) continue;
        const travel = Math.hypot(sx, sy);
        if (travel < .25 || travel > 12 || touchedIds.has(source.id)) continue;
        midX = (source.body.x + start.x) / 2;
        midY = (source.body.y + start.y) / 2;
        const radius = source.spec.length / 2 + 12 + travel / 2 + longest;
        w.vehHash.query(midX, midY, radius, checkSweep);
      }
    }
  }
  // Complete vehicle-to-vehicle chains before checking walkers. Otherwise a
  // car pushed sideways by another car can land on a pedestrian after its
  // one pedestrian query has already run for this tick.
  if (touched.length) settleChain(w, touched, handled);
  for (a of w.vehicles.values()) {
    if (a.towedBy && !a.liftedEnd) continue;
    A = a.body;
    // Most vehicles have nobody within reach. Only compute a rotation for
    // a nearby walker and sample the road height after a geometric hit.
    orientationReady = elevationReady = false;
    hl = a.spec.length / 2;
    hw = a.spec.width / 2;
    if (flying(a)) continue;
    pedestrianReach = hl + hw + PED_RADIUS;
    path = drivePath(a, w.time);
    if (path) {
      let extra = 0;
      for (let i = 0; i < path.count; i++) {
        const q = path.steps[i];
        extra = Math.max(extra, Math.abs(q.x - A.x), Math.abs(q.y - A.y));
      }
      pedestrianReach += extra;
    }
    w.pedHash.query(A.x, A.y, pedestrianReach, pedestrianContact);
    if (path) path.count = 0;
  }
  // Peds push each other apart.
  let p: Ped;
  const separate = (o: Ped) => {
    if (o.id <= p.id || o.dead || o.vehicle) return;
    const dx = o.body.x - p.body.x, dy = o.body.y - p.body.y;
    const d2 = dx * dx + dy * dy, min = PED_RADIUS * 2;
    if (d2 >= min * min) return;
    const d = Math.sqrt(d2), overlap = min - d;
    // Spawning at an identical position has no separation normal.
    const nx = d > 0 ? dx / d : Math.cos(p.body.angle + Math.PI / 2);
    const ny = d > 0 ? dy / d : Math.sin(p.body.angle + Math.PI / 2);
    // A player's own screen predicts where they walk but not this shove, so a passer-by bumping
    // them is a nudge out of nowhere when the snapshot lands: the passer-by gives way instead.
    // Two players (or two passers-by) share it.
    const pp = !!p.player, op = !!o.player;
    const mine = pp === op ? overlap / 2 : pp ? 0 : overlap, theirs = overlap - mine;
    p.body.x -= nx * mine; p.body.y -= ny * mine;
    o.body.x += nx * theirs; o.body.y += ny * theirs;
    w.statics.resolveCircle(p.body, PED_RADIUS);
    w.statics.resolveCircle(o.body, PED_RADIUS);
  };
  for (p of w.peds.values()) {
    if (!p.vehicle && !p.dead) w.pedHash.query(p.body.x, p.body.y, 1, separate);
  }
}

/** A swinging trailer can shove a nearby vehicle after the ordinary
 * contact phase. Settle only those affected cars before snapshots, so their
 * next car-to-car contact is not delayed a tick. No extra work without hits. */
export function settleTrailerContacts(w: World, moved: Vehicle[]): void {
  if (moved.length) settleChain(w, moved, new Set<string>());
}

/** Position-only correction for active contact islands. Each wave samples
 * every pair BEFORE moving any body. Applying all changes together avoids
 * making a vehicle's outcome depend on hash iteration order. The per-wave
 * cap prevents a single deeply overlapped pair from teleporting apart.
 * Momentum and crash damage are still applied once per new contact. */
export const CONTACT_STEP_MAX = 0.8;
/** Total positional correction allowed in one authoritative tick. A cluster
 * may require many small solver waves, but those waves must not add up to an
 * instant multi-meter teleport. Residual penetration settles next tick. */
export const CONTACT_TICK_MAX = 1.5;
export function boundedCorrection(dx: number, dy: number): { dx: number; dy: number } {
  const length = Math.hypot(dx, dy);
  const scale = length > CONTACT_STEP_MAX ? CONTACT_STEP_MAX / length : 1;
  return { dx: dx * scale, dy: dy * scale };
}

function settleChain(w: World, initial: Vehicle[], handled: Set<string>): void {
  const MAX_WAVES = 32, SLOP = 0.001;
  const moved = new Set<Vehicle>();
  const firstPose = new Map<Vehicle, { x: number; y: number }>();
  const rebuild = () => {
    w.vehHash.clear();
    for (const v of w.vehicles.values()) w.vehHash.insert(v, v.body.x, v.body.y);
  };
  // The swept pass may have rewound a car. After that the hash holds
  // live references, so only crossing a cell boundary changes membership.
  let dirty = true;
  let frontier = initial;
  for (let pass = 0; pass < MAX_WAVES && frontier.length; pass++) {
    if (dirty) rebuild();
    dirty = false;
    const checked = new Set<string>();
    const contacts: { a: Vehicle; b: Vehicle; h: Hit; key: string;
      lockedA: boolean; lockedB: boolean }[] = [];
    const affected = new Set<Vehicle>();
    for (const source of frontier) {
      if (source.towedBy && !source.liftedEnd) continue;
      w.vehHash.query(source.body.x, source.body.y, source.spec.length / 2 + 24, (other) => {
        if (other.id === source.id) return;
        const a = source.id < other.id ? source : other;
        const b = source.id < other.id ? other : source;
        if ((b.towedBy && !b.liftedEnd) || b.towedBy === a.id || a.towedBy === b.id ||
            (a.towedBy && !a.liftedEnd) || flying(a) !== flying(b) || afloat(a) !== afloat(b)) return;
        const lockedA = !!(a.liftedEnd || a.wheelLoad), lockedB = !!(b.liftedEnd || b.wheelLoad);
        if (lockedA && lockedB) return;
        if (!a.spec.fifthWheel && !b.spec.fifthWheel) {
          const span = (a.spec.length + a.spec.width + b.spec.length + b.spec.width) / 2;
          if (Math.abs(a.body.x - b.body.x) > span || Math.abs(a.body.y - b.body.y) > span) return;
        }
        const key = `${a.id}:${b.id}`;
        if (checked.has(key)) return;
        checked.add(key);
        const za = w.statics.groundAt(a.body.x, a.body.y) + a.body.alt;
        const zb = w.statics.groundAt(b.body.x, b.body.y) + b.body.alt;
        if (za >= zb + b.spec.height || zb >= za + a.spec.height) return;
        const h = movingVehicleContact(contactBox(a, b), contactBox(b, a),
          a.body.vx, a.body.vy, b.body.vx, b.body.vy);
        if (!h || h.depth <= SLOP) return;
        contacts.push({ a, b, h, key, lockedA, lockedB });
        affected.add(a); affected.add(b);
      });
    }
    if (!contacts.length) break;
    // Pair order is deterministic regardless of vehicle insertion order.
    contacts.sort((x, y) => x.a.id - y.a.id || x.b.id - y.b.id);
    const shifts = new Map<Vehicle, { dx: number; dy: number }>();
    const add = (v: Vehicle, dx: number, dy: number) => {
      const prior = shifts.get(v);
      if (prior) { prior.dx += dx; prior.dy += dy; }
      else shifts.set(v, { dx, dy });
    };
    for (const { a, b, h, key, lockedA, lockedB } of contacts) {
      if (!handled.has(key)) {
        handled.add(key);
        // Zero positional depth: solve the one-time impulse without mutating
        // positions while other contacts are still being gathered.
        vehicleHit(w, a, b, { ...h, depth: 0 });
      }
      const [ma, mb] = bumpMasses(tunedSpec(a.spec, a.mods), tunedSpec(b.spec, b.mods));
      const ka = lockedA ? 0 : lockedB ? 1 : mb / (ma + mb);
      const kb = lockedB ? 0 : lockedA ? 1 : ma / (ma + mb);
      add(a, h.nx * h.depth * ka, h.ny * h.depth * ka);
      add(b, -h.nx * h.depth * kb, -h.ny * h.depth * kb);
    }
    // A car between two contacts receives their combined push, never two
    // independent teleports. Clamping affects only crowded active islands.
    for (const [v, delta] of shifts) {
      let origin = firstPose.get(v);
      if (!origin) {
        origin = { x: v.body.x, y: v.body.y };
        firstPose.set(v, origin);
      }
      const correction = boundedCorrection(delta.dx, delta.dy);
      // The normal per-wave cap is not enough: repeated relaxation waves
      // could add to several meters in one 30 Hz tick. Limit the net motion
      // from this vehicle's original position, preserving its direction.
      const fromX = v.body.x + correction.dx - origin.x;
      const fromY = v.body.y + correction.dy - origin.y;
      const length = Math.hypot(fromX, fromY);
      const scale = length > CONTACT_TICK_MAX ? CONTACT_TICK_MAX / length : 1;
      const x = origin.x + fromX * scale, y = origin.y + fromY * scale;
      if (!dirty && !sameCell(v.body.x, v.body.y, x, y)) dirty = true;
      v.body.x = x;
      v.body.y = y;
      moved.add(v);
    }
    frontier = [...affected].sort((a, b) => a.id - b.id);
  }
  if (!moved.size) return;
  if (dirty) rebuild();
  for (const v of moved) for (const sid of v.seats) {
    const ped = sid ? w.peds.get(sid) : undefined;
    if (ped) { ped.body.x = v.body.x; ped.body.y = v.body.y; ped.body.alt = v.body.alt; }
  }
}

function rollingCrashRepeat(a: Vehicle, b: Vehicle, time: number): boolean {
  // Stable ID order in both the primary and island passes.
  const first = a.id < b.id ? a : b, second = a.id < b.id ? b : a;
  let times = recentCrash.get(first);
  if (!times) { times = new WeakMap<Vehicle, number>(); recentCrash.set(first, times); }
  const prev = times.get(second);
  if (prev !== undefined && time - prev >= 0 && time - prev < GROUND_CRASH_PULSE) return true;
  times.set(second, time);
  return false;
}

function vehicleHit(w: World, a: Vehicle, b: Vehicle, h: Hit): void {
  // The same bump a player's own car is predicted with (shared/sim/dynamic.ts). A wheel lift holds
  // its car to the rig: that end doesn't give way, the other vehicle takes it all. Each at its tuned
  // weight (armor's heavy: shared/sim/tuning.ts).
  const sa = tunedSpec(a.spec, a.mods), sb = tunedSpec(b.spec, b.mods);
  w.traceContact?.(a, b);
  const impact = bump(a.body, sa, b.body, sb, h, afloat(a), !!(a.liftedEnd || a.wheelLoad), !!(b.liftedEnd || b.wheelLoad));
  if (impact <= 0) return;
  if (rollingContact(sa, sb) && rollingCrashRepeat(a, b, w.time)) return;
  const [ma, mb] = bumpMasses(sa, sb);
  if (impact > RULES.crashSafe) {
    const base = (impact - RULES.crashSafe) * RULES.crashDamage;
    const da = a.seats[0], db = b.seats[0];
    // Each takes the dent on the side facing the other (the normal points from b toward a).
    damageVehicle(w, a, base * clamp(mb / ma, 0.15, 4) * (b.spec.crushes ? 4 : 1), db, { x: a.body.x - h.nx * 50, y: a.body.y - h.ny * 50 });
    damageVehicle(w, b, base * clamp(ma / mb, 0.15, 4) * (a.spec.crushes ? 4 : 1), da, { x: b.body.x + h.nx * 50, y: b.body.y + h.ny * 50 });
    // Metal on metal strikes sparks (a horse or a wagon doesn't: shared/materials.ts).
    if (impact > 8 && materialOf(a.spec).dents && materialOf(b.spec).dents) w.emit(FX.Spark, Math.round((a.body.x + b.body.x) / 2), Math.round((a.body.y + b.body.y) / 2));
    for (const v of [a, b]) {
      v.seats.forEach((sid, seat) => {
        const occ = sid ? w.peds.get(sid) : undefined;
        if (occ && impact > 14) damagePed(w, occ, (impact - 14) * (exposed(v.spec, seat) ? 6 : 1.5), v === a ? db : da, { vehicle: true });
      });
    }
  }
}

function finishPair(w:World,a:Vehicle,b:Vehicle,remaining:number) {
  if (!remaining || !rollingContact(a.spec,b.spec)) return;
  for (const v of [a,b]) if (!v.liftedEnd && !v.wheelLoad)
    finishContact(v.body,v.spec,remaining,w.statics);
}
