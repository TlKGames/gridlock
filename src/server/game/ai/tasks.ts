import { survey,station,side,project } from '../../../shared/world/roadSurface';
// On-foot AI tasks. Each sets the ped's controls/aim/trigger for this tick.
import { angleDiff, dist } from '../../../shared/math';
import { RULES, WEAPONS } from '../../../shared/packs';
import { Mode } from '../../../shared/protocol';
import type { Ped, TaskName } from '../entities';
import { freeSeat, seatPed } from '../factory';
import { doorReach, draggable, dragOut, stopped } from './dragOut';
import type { World } from '../world';
import { CYCLE } from '../../../shared/world/traffic';
import { footDirection, resetFootRoute } from './footNavigation';
import { safeToCross } from './pedCrossings';
import { approach, MEDICAL_TIMEOUT, nextPatient, needsMedic } from './medicalScene';
import { reachDist } from './doors';
import { soldierHostile } from './soldiers';
import { route } from '../systems/lifts';
import { getUp, reviveNpc } from '../systems/revive';
import { gunfight } from './combat';
import { gurneyRun, startGurney, wantsGurney } from './gurney';

export function setTask(p: Ped, task: TaskName, target = 0, tx = 0, ty = 0): void {
  const ai = p.ai!;
  resetFootRoute(p);
  p.coverCrouch = false;
  ai.task = task; ai.t = 0; ai.target = target; ai.tx = tx; ai.ty = ty; ai.workT = 0; ai.fight = undefined;
  // Called off a gurney run: the gurney's let go (whoever's on it is left where they are: ai/gurney.ts).
  if (ai.gurney) { ai.gurney = undefined; p.wheeling = false; }
  if (task !== 'wander') ai.crossing = 'none';
}

function stop(p: Ped): void {
  p.ctl.mx = 0; p.ctl.my = 0;
}

/** Steers toward a point with simple unsticking. Returns remaining distance. */
export function moveToward(w: World, p: Ped, tx: number, ty: number, speed: number, _dt: number): number {
  // Someone on another floor of a building (world/levels.ts): go via its door and elevator.
  const via = route(w, p, tx, ty);
  if (via) { tx = via.x; ty = via.y; }
  const dx = tx - p.body.x, dy = ty - p.body.y;
  const d = Math.hypot(dx, dy);
  if (d < 0.05) { stop(p); return d; }
  if (speed <= p.spec.walkSpeed) speed *= p.walkFactor ?? 1;
  const { x: mx, y: my } = footDirection(w, p, { x: tx, y: ty }, speed);
  const k = speed / Math.max(speed, p.spec.runSpeed);
  p.ctl.mx = mx * k; p.ctl.my = my * k;
  p.ctl.sprint = speed > p.spec.walkSpeed * 1.5;
  if (!p.trigger) p.aim = Math.atan2(my, mx);
  return d;
}

const ringCorner = (r: { x0: number; y0: number; x1: number; y1: number }, c: number): [number, number] => {
  const i = 1.5;
  return [c === 1 || c === 2 ? r.x1 - i : r.x0 + i, c >= 2 ? r.y1 - i : r.y0 + i];
};

function snapToBlock(w: World, p: Ped): boolean {
  const ai = p.ai!;
  let b = w.map.blockAt(p.body.x, p.body.y);
  if (!b) {
    outer: for (const d of [6, 10, 14, 20]) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) {
        b = w.map.blockAt(p.body.x + dx * d, p.body.y + dy * d);
        if (b) break outer;
      }
    }
  }
  if (!b) return false;
  ai.block = b.id;
  let best = 0, bd = Infinity;
  for (let c = 0; c < 4; c++) {
    const [cx, cy] = ringCorner(b.rect, c);
    const d = Math.hypot(cx - p.body.x, cy - p.body.y);
    if (d < bd) { bd = d; best = c; }
  }
  ai.corner = best;
  ai.cdir = w.rng.chance(0.5) ? 1 : -1;
  return true;
}

// A walker outside the block grid used to stop permanently after a
// failed block lookup. Follow the surveyed sidewalk until a block is near.
const avenueWalk=new WeakMap<Ped,{id:number;dir:number;sign:number}>();
function followAvenue(w:World,p:Ped,dt:number){
  const b=p.body,plan=survey(w.city);
  let leg=avenueWalk.get(p);
  if(!leg){
    const near=w.map.nearestSegment(b.x,b.y),road=plan.roads.get(near.seg.id);
    if(!road)return false;
    const q=station(road,near.t);
    leg={id:near.seg.id,dir:p.id%2?1:-1,sign:(b.x-q.x)*q.nx+(b.y-q.y)*q.ny>=0?1:-1};
    avenueWalk.set(p,leg);
  }
  const road=plan.roads.get(leg.id)!;
  const end=leg.dir>0?road.end:road.start;
  const t=leg.dir>0?road.length-end.trim:end.trim;
  const at=project(road,b.x,b.y).t;
  const aim=leg.dir>0?Math.min(at+4,t):Math.max(at-4,t);
  const q=station(road,aim),goal=side(q,leg.sign*(q.half+1));
  if(moveToward(w,p,goal.x,goal.y,p.spec.walkSpeed,dt)<1.5&&aim===t){
    if(end.other){
      const node=leg.dir>0?road.seg.b:road.seg.a;
      const dir=end.other.a===node?1:-1;
      leg.sign*=dir*leg.dir;leg.dir=dir;leg.id=end.other.id;
    }else leg.dir*=-1;
  }
  return true;
}

/** Walks the sidewalk ring around a block, sometimes crossing to a neighboring block. */
export function wander(w: World, p: Ped, dt: number): void {
  const ai = p.ai!;
  if(ai.block<0){
    if((avenueWalk.has(p)&&Math.floor(w.time+dt)===Math.floor(w.time))||!snapToBlock(w,p)){
      if(!w.city.geography?.valley||!followAvenue(w,p,dt))stop(p);
      return;
    }
    avenueWalk.delete(p);
  }
  const block = w.city.blocks[ai.block];
  if (ai.crossing === 'waiting') {
    const waited = ai.workT;
    ai.workT += dt;
    if (waited > 0 && Math.floor(waited * 4) === Math.floor(ai.workT * 4)) { stop(p); return; }
    if (!safeToCross(w, p, ai.tx, ai.ty)) {
      // A wreck or parked car can block this crossing indefinitely. Try the next corner.
      if (ai.workT > CYCLE + 3) {
        ai.crossing = 'none';
        ai.corner = (ai.corner + ai.cdir + 4) % 4;
      }
      stop(p);
      return;
    }
    ai.crossing = 'walking';
  }
  const [tx, ty] = ai.crossing === 'walking' ? [ai.tx, ai.ty] : ringCorner(block.rect, ai.corner);
  const d = moveToward(w, p, tx, ty, p.spec.walkSpeed, dt);
  if (d > 1.2) return;
  if (ai.crossing === 'walking') { ai.crossing = 'none'; snapToBlock(w, p); return; }
  if (w.rng.chance(0.3)) {
    const c = ai.corner;
    const outs: [number, number][] = [[[0, -1], [-1, 0]], [[0, -1], [1, 0]], [[0, 1], [1, 0]], [[0, 1], [-1, 0]]][c] as [number, number][];
    const [ox, oy] = w.rng.pick(outs);
    for (let s = 8; s <= 26; s += 2) {
      const nb = w.map.blockAt(tx + ox * s, ty + oy * s);
      if (nb && nb.id !== block.id) {
        ai.tx = tx + ox * (s + 1.5); ai.ty = ty + oy * (s + 1.5);
        ai.crossing = 'waiting';
        ai.workT = 0;
        stop(p);
        return;
      }
      if (w.map.isWater(tx + ox * s, ty + oy * s)) break;
    }
  }
  if (w.rng.chance(0.06)) ai.cdir = ai.cdir === 1 ? -1 : 1;
  ai.corner = (ai.corner + ai.cdir + 4) % 4;
}

export function standAt(w: World, p: Ped, dt: number): void {
  const post = p.ai!.post;
  // Through the points on the way there first, each passed once it's near (no stopping at them).
  while (post?.via?.length && dist(p.body.x, p.body.y, post.via[0].x, post.via[0].y) < VIA_REACHED) post.via.shift();
  const via = post?.via?.[0];
  if (via) { moveToward(w, p, via.x, via.y, post!.run ? p.spec.runSpeed : p.spec.walkSpeed, dt); return; }
  // A spot with a pose (a dancer's), or marked exact, is walked right onto; any other, near enough.
  const d = post ? dist(p.body.x, p.body.y, post.x, post.y) : 0;
  if (post && d > (post.pose || post.exact ? 0.3 : 1)) {
    const speed = post.run ? p.spec.runSpeed : p.spec.walkSpeed;
    // A way already found clear (missions/floorPath.ts): straight at it, no detours.
    if (post.straight) {
      const k = speed / Math.max(speed, p.spec.runSpeed);
      p.ctl.mx = ((post.x - p.body.x) / d) * k; p.ctl.my = ((post.y - p.body.y) / d) * k;
      p.ctl.sprint = !!post.run;
      p.aim = Math.atan2(p.ctl.my, p.ctl.mx);
      return;
    }
    moveToward(w, p, post.x, post.y, speed, dt);
    return;
  }
  stop(p);
  // Talking with someone (systems/meet.ts): facing them till the chat's over or they've walked off.
  const heed = p.ai!.heed, t = heed && heed.until > w.time ? w.peds.get(heed.id) : undefined;
  if (t && !t.dead && dist(p.body.x, p.body.y, t.body.x, t.body.y) <= HEED_REACH) p.aim = Math.atan2(t.body.y - p.body.y, t.body.x - p.body.x);
  else if (post) { p.ai!.heed = undefined; p.aim = post.angle; }
}

/** How far someone you're talking with can wander before a posted person turns back to their work
 *  (the same as a chat's: brain.ts 'chat'). */
const HEED_REACH = 6;
/** How near (m) a point on the way to a post counts as passed. */
const VIA_REACHED = 0.8;

export function flee(w: World, p: Ped, dt: number): boolean {
  const ai = p.ai!;
  const dx = p.body.x - ai.tx, dy = p.body.y - ai.ty;
  const d = Math.hypot(dx, dy) || 1;
  moveToward(w, p, p.body.x + (dx / d) * 10, p.body.y + (dy / d) * 10, p.spec.runSpeed, dt);
  return ai.t > 7 || d > 60;
}

/** Switches to the best weapon that still has ammo. */
export function armBest(p: Ped): void {
  for (let i = p.weapons.length - 1; i >= 0; i--) {
    const h = p.weapons[i];
    const s = WEAPONS[h.w];
    if (s.clip === 0 || h.clip + h.ammo > 0) {
      if (p.wi !== i) { p.wi = i; p.reloadT = 0; }
      return;
    }
  }
}

export function attack(w: World, p: Ped, dt: number): boolean {
  const ai = p.ai!;
  const t = w.peds.get(ai.target);
  if (!t || t.dead || (t.player && t.player.mode >= Mode.Dead)) { p.trigger = false; return true; }
  // Soldiers stand down once a player is off the base, not wanted enough and not fighting them.
  if (p.spec.behaviour === 'military' && !soldierHostile(w, p, t)) { p.trigger = false; return true; }
  // The police stop once a player's no longer wanted.
  if (p.spec.behaviour === 'police' && t.player && t.player.wanted === 0) { p.trigger = false; return true; }
  armBest(p);
  const pos = w.pedPos(t);
  // On another floor: as far as the way round through the building, and out of sight.
  const { d, sameFloor } = reachDist(p.body.x, p.body.y, pos.x, pos.y);
  if (d > 110 || (d > 70 && ai.t > 20)) { p.trigger = false; return true; }
  const spec = WEAPONS[p.weapons[p.wi].w];
  const want = Math.atan2(pos.y - p.body.y, pos.x - p.body.x);
  // A player in a car they can be pulled out of: fists and blades go to the door, and so does a gun
  // close by once it's stopped; whoever's at it then drags them out (ai/dragOut.ts) and has at them
  // on the road.
  const car = draggable(w, t);
  const toDoor = car && (spec.kind === 'melee' || (stopped(car) && d < 10));
  const range = toDoor ? doorReach(car) : spec.kind === 'melee' ? 1.1 : Math.min(spec.range * 0.75, 32);
  const los = sameFloor && !w.statics.raycast(p.body.x, p.body.y, pos.x, pos.y, 1.2);
  if (car && los && d <= doorReach(car) && stopped(car)) {
    stop(p);
    p.aim = want; p.trigger = false;
    dragOut(w, p, t, car, dt);
    return false;
  }
  ai.workT = 0;
  // A gun: bursts, cover and turns at firing (ai/combat.ts).
  if (!toDoor && spec.kind !== 'melee') { gunfight(w, p, t, pos, d, los, range, spec, dt); return false; }
  if (d > range || !los) {
    moveToward(w, p, pos.x, pos.y, p.spec.runSpeed, dt);
    p.aim = want; p.trigger = false;
    return false;
  }
  stop(p);
  p.aim = p.aim + angleDiff(p.aim, want) * Math.min(1, dt * 10);
  const aligned = Math.abs(angleDiff(p.aim, want)) < 0.2;
  p.trigger = aligned && (spec.auto || !p.triggerPrev);
  return false;
}

export function revive(w: World, p: Ped, dt: number): boolean {
  const ai = p.ai!;
  // Wheeling someone to the ambulance on the gurney (ai/gurney.ts), then on to the next.
  if (ai.gurney) return gurneyRun(w, p, dt) ? !nextPatient(w, p) : false;
  const body = w.peds.get(ai.target);
  if (!body || !needsMedic(body)) {
    stop(p);
    return !nextPatient(w, p);
  }
  const { x, y } = body.body;
  const { d, sameFloor } = reachDist(p.body.x, p.body.y, x, y);
  if (!sameFloor || d > 1.3 || w.statics.raycast(p.body.x, p.body.y, x, y, 1.2)) {
    // Getting nowhere: reach over whatever's in the way if they're close, or give them up.
    const next = approach(w, p, body, d, sameFloor);
    if (next === 'give-up') { stop(p); return !nextPatient(w, p); }
    if (next === 'walk') {
      ai.workT = 0;
      moveToward(w, p, x, y, p.spec.runSpeed, dt);
      return false;
    }
  }
  stop(p);
  // Kneeling at them, facing them: the hands warmed, then laid on (client render/revivePose.ts).
  p.aim = p.body.angle = Math.atan2(y - p.body.y, x - p.body.x);
  ai.workT += dt;
  if (ai.workT < RULES.revive.medic) return false;
  // Looked over: too badly hurt to get up here, they go on the gurney (ai/gurney.ts).
  if (wantsGurney(w, p, body)) { startGurney(p, body); return false; }
  // A player down (systems/revive.ts): up, paying the hospital's fee; gone already (WASTED, or got
  // up by someone else), there's no one to treat.
  if (body.player) {
    if (body.player.down) { getUp(w, body.player, body, true); w.notify('info', 'A paramedic got you up. Hospital fee paid.', body.player); }
    return !nextPatient(w, p);
  }
  reviveNpc(w, body, p);
  const scene = w.squads.get(ai.squad)?.incident;
  if (scene) scene.expires = w.time + MEDICAL_TIMEOUT;
  return !nextPatient(w, p);
}

export function extinguish(w: World, p: Ped, dt: number): boolean {
  const ai = p.ai!;
  let near: { x: number; y: number } | null = null, nd = Infinity;
  for (const f of w.fires.values()) {
    const d = dist(ai.tx, ai.ty, f.x, f.y);
    if (d < 25 && d < nd) { nd = d; near = f; }
  }
  for (const v of w.vehicles.values()) {
    if (v.burning < 0) continue;
    const d = dist(ai.tx, ai.ty, v.body.x, v.body.y);
    if (d < 25 && d < nd) { nd = d; near = v.body; }
  }
  if (!near || ai.t > 40) return true;
  const d = moveToward(w, p, near.x, near.y, p.spec.runSpeed, dt);
  if (d > 6) return false;
  stop(p);
  p.aim = Math.atan2(near.y - p.body.y, near.x - p.body.x);
  ai.workT += dt;
  for (const f of w.fires.values()) if (dist(near.x, near.y, f.x, f.y) < 7) f.life -= dt * 4;
  for (const v of w.vehicles.values()) {
    if (v.burning >= 0 && dist(near.x, near.y, v.body.x, v.body.y) < 7) { v.burning = -1; v.hp = Math.max(v.hp, 1); }
  }
  return false;
}

/** Walks back to the crew vehicle (ai.target) and gets in. */
export function returnToVehicle(w: World, p: Ped, dt: number): boolean {
  const v = w.vehicles.get(p.ai!.target);
  if (!v || v.wrecked || p.ai!.t > 30) return true;
  // Approach the door from outside. Pedestrian navigation correctly treats the vehicle center as blocked.
  const b = v.body, c = Math.cos(b.angle), s = Math.sin(b.angle);
  const dx = p.body.x - b.x, dy = p.body.y - b.y;
  const side = (dy * c - dx * s >= 0 ? 1 : -1) * (v.spec.width / 2 + 0.9);
  const along = Math.max(-v.spec.length * 0.3, Math.min(v.spec.length * 0.3, dx * c + dy * s));
  const door = {x: b.x + along * c - side * s, y: b.y + along * s + side * c};
  moveToward(w, p, door.x, door.y, p.spec.runSpeed, dt);
  if (Math.hypot(door.x - p.body.x, door.y - p.body.y) > 1.65 ||
      w.statics.raycast(p.body.x, p.body.y, door.x, door.y, 1.2)) return false;
  const driver = v.authorizedDriver && w.peds.get(v.authorizedDriver);
  if (p.duty && !v.seats[0] && driver && driver !== p && !driver.dead) return false;
  const seat = v.seats[0] ? freeSeat(v, 1) : 0;
  if (seat < 0) return true;
  seatPed(w, p, v, seat);
  setTask(p, seat === 0 ? 'drive' : 'none');
  return false;
}
