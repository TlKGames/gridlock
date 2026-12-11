// Nearby vehicles are sampled once by EntityStore, including the lead for
// local prediction. Contacts must use the same pose the player sees.
import { VEHICLES } from '../../shared/packs';
import { EK } from '../../shared/protocol';
import { bumpMasses, vehicleContact, type Obb } from '../../shared/sim/dynamic';
import { sweptVehicleContact } from '../../shared/sim/sweptContact';
import { pedTop } from '../../shared/sim/aimRay';
import { DT, PED_RADIUS } from '../../shared/sim/physics';
import { flies, floats } from '../../shared/sim/kinds';
import { obbVsCircle, type StaticWorld } from '../../shared/world/collision';
import { circleVsObb2 } from '../../shared/world/shapes';
import type { EntityStore, ViewEntity } from '../net/entities';

/** Only vehicles this close (m) can be in the way within a tick. */
const NEAR = 30;

/** Maximum time bias for both the displayed vehicle and its contact box. */
const MAX_LEAD = 0.3;

/** Advance from the usual interpolation clock toward input arrival, in seconds. */
export function obstacleLead(rttMs: number, delayMs: number): number {
  return Math.min(MAX_LEAD, (delayMs + rttMs) / 1000 + DT);
}

/** How far (m) your eyes keep from a vehicle's side or a container's (the near plane's 5 cm). */
const EYE_CLEAR = 0.15;

/** First person on foot: moves your eyes (p, `z` over the ground) out of any vehicle taller than
 *  them or solid thing they've ended up inside (street audit C1), which would otherwise fill the
 *  screen with its dark inside. */
export function eyeClear(store: EntityStore, statics: StaticWorld, p: { x: number; y: number }, z: number): void {
  statics.resolveCircle(p, EYE_CLEAR, z);
  for (const e of store.all.values()) {
    if (e.kind !== EK.Veh || Math.abs(e.x - p.x) > 12 || Math.abs(e.y - p.y) > 12) continue;
    const spec = VEHICLES[e.data[2]];
    if (!spec || spec.height < z - 0.1 || e.alt > z) continue;
    const h = circleVsObb2(p.x, p.y, EYE_CLEAR, { cx: e.x, cy: e.y, ux: Math.cos(e.angle), uy: Math.sin(e.angle), hl: spec.length / 2, hw: spec.width / 2 });
    if (h) { p.x += h.nx * h.depth; p.y += h.ny * h.depth; }
  }
}

/** `ownVid`: the vehicle you're in (0 on foot); `afloat`: you're in a boat. */
export function vehicleObstacles(store: EntityStore, x: number, y: number, ownVid: number, afloat: boolean): Obb[] {
  const out: Obb[] = [];
  for (const e of store.all.values()) {
    if (e.kind !== EK.Veh || e.id === ownVid || Math.abs(e.x - x) > NEAR || Math.abs(e.y - y) > NEAR) continue;
    const spec = VEHICLES[e.data[2]];
    if (!spec || (flies(spec) && e.alt > 2) || floats(spec) !== afloat) continue;
    out.push({ x: e.x, y: e.y, angle: e.angle, hl: spec.length / 2, hw: spec.width / 2, id: e.id, vx: e.vx, vy: e.vy, heft: spec, h: spec.height, alt: e.alt });
  }
  return out;
}

/** Visual-only continuation of an immediate predicted impact in any direction.
 *  The predictor shows a struck car moving before the server snapshot arrives;
 *  propagate only the NEW overlap caused by that motion through neighboring
 *  vehicles (including side impacts), not stale snapshot intersections.
 *
 *  Operates only on frame-local interpolated poses, never authoritative
 *  physics, damage or snapshot history. No local kick means no work. */
export function propagateVehicleKicks(store: EntityStore, kicks: ReadonlyMap<number, { dx: number; dy: number; vx?: number; vy?: number }>,
    ownVid: number, statics: StaticWorld, ownPid = 0): void {
  if (!kicks.size) return;
  // Every queued displacement records how far THIS frame moved the source.
  // Only increased penetration due to that movement may propagate; a stale
  // snapshot overlap must never teleport an unrelated vehicle sideways.
  const queue: { e: ViewEntity; dx: number; dy: number; vx: number; vy: number; x: number; y: number }[] = [];
  const roots = new Set<number>(), pairPasses = new Map<string, number>();
  const displaced = new Map<number, { dx: number; dy: number }>();
  for (const [id, k] of kicks) {
    const e = store.all.get(id);
    if (!e || e.kind !== EK.Veh || id === ownVid ||
        Math.hypot(k.dx, k.dy, k.vx ?? 0, k.vy ?? 0) < 1e-5) continue;
    roots.add(id);
    displaced.set(id, { dx: k.dx, dy: k.dy });
    queue.push({ e, dx: k.dx, dy: k.dy, vx: k.vx ?? 0, vy: k.vy ?? 0, x: e.x, y: e.y });
  }
  if (!queue.length) return;
  const vehicles: ViewEntity[] = [];
  for (const e of store.all.values()) if (e.kind === EK.Veh && e.id !== ownVid) vehicles.push(e);
  // Follow bumper, angled and side contacts in the direction of the source
  // kick. A pair is handled once, but a car may receive kicks from two
  // different neighbors during the same chain.
  // A collision may run across more than three queued cars. The cap limits
  // pathological piles while keeping ordinary traffic entirely unchanged.
  for (let i = 0; i < queue.length && i < 96; i++) {
    const { e: a, dx, dy, vx, vy, x, y } = queue[i], sa = VEHICLES[a.data[2]];
    if (!sa) continue;
    const floatA = floats(sa), airA = flies(sa) && a.alt > 2;
    // This queued kick owns the pose at which it happened. Another hit may
    // have moved the same actor again before this entry is visited.
    const movedFrom = { x: x - dx, y: y - dy, angle: a.angle, hl: sa.length / 2, hw: sa.width / 2 };
    const current = { x, y, angle: a.angle, hl: sa.length / 2, hw: sa.width / 2 };
    // Resolve the earliest downstream contact FIRST. Moving every car on the
    // swept path independently creates a pile of cars at the same position
    // instead of passing the shove from one bumper/side to the next.
    let nearest: { e: ViewEntity; key: string; t: number; dx: number; dy: number; vx: number; vy: number } | undefined;
    for (const b of vehicles) {
      if (roots.has(b.id) || b.id === a.id) continue;
      const key = a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`;
      if ((pairPasses.get(key) ?? 0) >= 8) continue;
      const sb = VEHICLES[b.data[2]];
      if (!sb || floats(sb) !== floatA || (flies(sb) && b.alt > 2) !== airA) continue;
      const span = (sa.length + sa.width + sb.length + sb.width) / 2;
      // Broad phase covers the source's whole kick path, not only its final
      // position. A large T-bone displacement can cross a narrow vehicle
      // completely between rendered frames.
      const prevX = x - dx, prevY = y - dy;
      // Include a short predicted motion window to let a newly struck car
      // transfer its impulse to the next bumper without network delay.
      const LOOKAHEAD = .08;
      if (Math.abs((x + prevX) / 2 - b.x) > span + Math.abs(dx) / 2 + Math.abs(vx) * LOOKAHEAD ||
          Math.abs((y + prevY) / 2 - b.y) > span + Math.abs(dy) / 2 + Math.abs(vy) * LOOKAHEAD) continue;
      const za = statics.groundAt(a.x, a.y) + a.alt, zb = statics.groundAt(b.x, b.y) + b.alt;
      if (za >= zb + sb.height || zb >= za + sa.height) continue;
      const other = { x: b.x, y: b.y, angle: b.angle, hl: sb.length / 2, hw: sb.width / 2 };
      const prior = vehicleContact(movedFrom, other);
      const end = vehicleContact(current, other);
      // Exact swept SAT cannot step over a narrow car when the visual
      // correction crosses the entire footprint between rendered frames.
      // Keep the first incoming normal even when final SAT flips faces.
      const swept = prior ? null : sweptVehicleContact(
        current, movedFrom.x, movedFrom.y, other, other.x, other.y);
      const forecast = !prior && !end && !swept && (vx * vx + vy * vy > .01)
        ? sweptVehicleContact(
          { ...current, x: current.x + vx * LOOKAHEAD, y: current.y + vy * LOOKAHEAD },
          current.x, current.y, other, other.x, other.y)
        : null;
      const hit = prior ?? (swept ? { nx: swept.nx, ny: swept.ny, depth: 0 }
        : forecast ? { nx: forecast.nx, ny: forecast.ny, depth: 0 } : end);
      if (!hit) continue;
      const remaining = swept ? 1 - swept.t : 1;
      // hit.normal points from b toward a. Only kick b when a moves INTO it.
      const approach = -(dx * hit.nx + dy * hit.ny);
      const closing = -(vx * hit.nx + vy * hit.ny);
      if (approach <= 1e-4 && (!forecast || closing <= .01)) continue;
      // Pre-existing interpolation overlap is not a new impact. For a new
      // intersection, use travel remaining after first touch; this also
      // handles a fast side hit that fully crossed the neighbor's footprint.
      // Along the *first* face, find how much of the kick has gone beyond
      // contact. A later SAT result may switch to a different face in a deep
      // side hit; using that changed depth can send the second car through
      // the third. Preserve only NEW displacement when already intersecting.
      const induced = prior
        ? Math.max(0, (end?.depth ?? 0) - prior.depth)
        : approach * remaining;
      // The final box must also clear the struck car. In a deep overlap the
      // shortest-axis normal may point across the wrong side, so project
      // both boxes onto the first contact's normal instead.
      const ca = Math.cos(current.angle), saSin = Math.sin(current.angle);
      const cb = Math.cos(other.angle), sbSin = Math.sin(other.angle);
      const projectA = current.hl * Math.abs(ca * hit.nx + saSin * hit.ny) +
        current.hw * Math.abs(-saSin * hit.nx + ca * hit.ny);
      const projectB = other.hl * Math.abs(cb * hit.nx + sbSin * hit.ny) +
        other.hw * Math.abs(-sbSin * hit.nx + cb * hit.ny);
      const signedDistance = (current.x - other.x) * hit.nx +
        (current.y - other.y) * hit.ny;
      const penetration = projectA + projectB - signedDistance;
      // A car that has passed *through* another needs the full separation
      // distance measured on the entry face. Clamping to approach alone
      // leaves the downstream car inside the next one and breaks long chains.
      const [ma, mb] = bumpMasses(sa, sb);
      const share = ma / (ma + mb);
      const transferredSpeed = Math.max(0, closing) * 1.14 * share;
      const anticipated = forecast ? transferredSpeed * LOOKAHEAD * (1 - forecast.t) : 0;
      const extra = forecast ? anticipated : prior
        ? Math.min(approach, Math.max(0, induced))
        : Math.max(induced, penetration > 0 ? penetration : 0);
      if (extra <= 1e-4 && transferredSpeed <= .01) continue;
      const t = prior ? 0 : swept?.t ?? forecast?.t ?? 1;
      if (!nearest || t < nearest.t) nearest = {
        e: b, key, t, dx: -hit.nx * extra, dy: -hit.ny * extra,
        vx: -hit.nx * transferredSpeed, vy: -hit.ny * transferredSpeed,
      };
    }
    if (nearest) {
      const b = nearest.e, ox = nearest.dx, oy = nearest.dy;
      b.x += ox; b.y += oy;
      pairPasses.set(nearest.key, (pairPasses.get(nearest.key) ?? 0) + 1);
      const total = displaced.get(b.id) ?? { dx: 0, dy: 0 };
      total.dx += ox; total.dy += oy;
      displaced.set(b.id, total);
      queue.push({ e: b, dx: ox, dy: oy, vx: nearest.vx, vy: nearest.vy, x: b.x, y: b.y });
    }
  }

  // A freshly displaced vehicle may now overlap someone on foot. Show only
  // that newly caused penetration, as the server does after solving vehicle
  // chains. Never move the local predicted player or a passenger in a car.
  const seated = new Set<number>();
  for (const v of vehicles) if (v.occ) {
    for (let i = 0; i < v.occ.length; i += 3) if (v.occ[i]) seated.add(v.occ[i]);
  }
  for (const [id, delta] of displaced) {
    const v = store.all.get(id);
    if (!v || !delta.dx && !delta.dy) continue;
    const spec = VEHICLES[v.data[2]];
    if (!spec || (flies(spec) && v.alt > 2)) continue;
    const bottom = statics.groundAt(v.x, v.y) + v.alt;
    const c = Math.cos(v.angle), sin = Math.sin(v.angle);
    for (const p of store.all.values()) {
      if (p.kind !== EK.Ped || p.id === ownPid || seated.has(p.id)) continue;
      if (Math.abs(p.x - v.x) > spec.length / 2 + spec.width / 2 + PED_RADIUS ||
          Math.abs(p.y - v.y) > spec.length / 2 + spec.width / 2 + PED_RADIUS) continue;
      const foot = statics.groundAt(p.x, p.y) + p.alt;
      if (foot >= bottom + spec.height || foot + pedTop(false) <= bottom) continue;
      const circle = { x: p.x, y: p.y, r: PED_RADIUS };
      const hit = obbVsCircle(v.x, v.y, c, sin, spec.length / 2, spec.width / 2, circle);
      if (!hit) continue;
      const approach = -(delta.dx * hit.nx + delta.dy * hit.ny);
      if (approach <= 1e-4) continue;
      const prior = obbVsCircle(v.x - delta.dx, v.y - delta.dy, c, sin,
        spec.length / 2, spec.width / 2, circle);
      const extra = Math.min(approach, hit.depth - (prior?.depth ?? 0));
      if (extra <= 1e-4) continue;
      p.x -= hit.nx * extra;
      p.y -= hit.ny * extra;
    }
  }
}
