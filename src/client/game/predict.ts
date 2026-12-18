import type { VehicleImpacts } from './vehicleImpacts';
import { roadBody } from '../../shared/sim/launch';
import { stepDive, swimming } from '../../shared/sim/diving';
// Client-side prediction of the local avatar (on foot or driving) with server reconciliation.
import { waterPace, depthAt, SWIM_DEPTH, limitSwimmer } from '../../shared/world/bathymetry';
import { FenceStrike, type FenceRun } from '../../shared/world/fenceRuns';
import { type CarMods, PEDS, PLAYER_ARCHETYPE, RINK, VEHICLES } from '../../shared/packs';
import { crouchFor, stepCrouch, stanceDrop, HEAD_GAP } from '../../shared/sim/combatStance';
import { pedTop, hitBox, wallHit } from '../../shared/sim/aimRay';
import { type CombatPose, NEUTRAL_POSE } from '../../shared/sim/combatPose';
import { stepCover, coverKind, shelterRequested, shelterCrouch, type CoverState } from '../../shared/sim/coverIntent';
import { ROOF_MIN } from '../../shared/sim/roofWalk';
import { stepSkate } from '../../shared/sim/skate';
import { rinkAt } from '../../shared/world/rinks';
import { armorOf } from '../../shared/garage';
import { driveSpec } from '../../shared/sim/tuning';
import { BTN, INPUT_HISTORY, type InputMsg, Mode, VF, type YouState } from '../../shared/protocol';
import { type Body, type Controls, copyBody, DT, emptyControls, fenceDrag, footPace, newBody, PED_RADIUS, stepFoot, stepTrailer, stepVehicle, trailerCentre, trailerBraking, type TrailerMotion, wearOf } from '../../shared/sim/physics';
import { unpackParts } from '../../shared/sim/parts';
import { RoadSnow } from '../../shared/sim/snow';
import { finishContact, rollingContact, blockBy, bump, movingVehicleContact, type Obb, vehicleContact } from '../../shared/sim/dynamic';
import { sweptAgainstMovingVehicle } from '../../shared/sim/sweptContact';
import { flies, floats } from '../../shared/sim/kinds';
import { type Move, moveFromWire, planPress, stepMove } from '../../shared/sim/parkour';
import type { StreetPropsView } from '../render/breakables';
import type { HedgeView } from '../render/hedgeView';
import type { CityMap } from '../../shared/world/city';
import type { StaticWorld } from '../../shared/world/collision';

/** An input not yet acknowledged, and whether jump was still held from before it (a replay starts
 *  from there). */
interface Pending { fence?: FenceRun; seq: number; inp: InputMsg; held: boolean; obstacles: Obb[] }

/** How quickly a hit car loses the speed your hit gave it (s), for drawing it ahead of the snapshots. */
const KICK_FADE = 0.6;
/** How far an impact-velocity preview travels during the time it leads the
 * latest authoritative snapshot. Integral of an exponentially decaying
 * velocity: continuous from zero with no arbitrary distance cap. */
export function impactTravel(age: number, lag: number, decay = KICK_FADE): number {
  const integrated = (time: number) => decay * (1 - Math.exp(-Math.max(0, time) / decay));
  return integrated(age) - integrated(age - lag);
}

export class Predictor {
  private readonly fenceStrike = new FenceStrike();
  onFence?: (strike: FenceStrike) => void;
  readonly body: Body = newBody(0, 0);
  readonly prev: Body = newBody(0, 0);
  private pending: Pending[] = [];
  private mode: Mode = Mode.Foot;
  private vtype = -1;
  /** The vehicle you're in (never an obstacle to itself). */
  private vid = 0;
  private ctl: Controls = emptyControls();
  active = false;
  crouched = false;
  pose: CombatPose = { ...NEUTRAL_POSE };
  prevPose: CombatPose = { ...NEUTRAL_POSE };
  private canStand = true;
  private stanceLock = false;
  /** Predicted trailer heading (rigs), now and at the previous tick for interpolation. */
  trailer = 0;
  /** And how it's moving (its mass: shared/sim/trailerBody.ts). */
  private trailerMotion: TrailerMotion = { rate: 0, vx: 0, vy: 0, at: NaN };
  prevTrailer = 0;
  /** Visual error offset that decays after corrections. */
  errX = 0;
  errY = 0;
  /** How far the last snapshot pulled you from where you were predicted (m; 0 on getting in or out). */
  pulled = 0;

  /** Other vehicles where they're drawn (set by the game each tick): the predicted car or ped stops
   *  at them instead of running into them until the server pulls it back out. */
  obstacles: Obb[] = [];
  /** A melee weapon (fists too) in hand: jump with Aim held is a dodge (set each tick by the game). */
  melee = false;
  thrown = false;
  coverState: CoverState = 0;
  /** A scratch body standing in for the vehicle you bump. */
  private other: Body = newBody(0, 0);
  /** Hits your car has just given other vehicles (kickOffsets); only live ticks add them. */
  contacts?: VehicleImpacts;
  contactLag = .12;
  private kicks: { tracked:boolean; id: number; t0: number; vx: number; vy: number; dvx: number; dvy: number; dav: number }[] = [];
  private live = false;
  /** The clock kicks are timed by (ms; a headless check runs its own). */
  clock = (): number => performance.now();
  /** Street props (render/breakables.ts): your car knocks them over at once, or stops at them when
   *  too slow, the same way the server does. */
  furniture: StreetPropsView | null = null;
  /** Yard hedges (render/hedgeView.ts): your car's break through one shows at once. */
  hedges: HedgeView | null = null;
  /** Your car ran into a street prop it was too slow to knock over (prop, speed into it m/s). */
  onBlocked: (i: number, into: number) => void = () => {};

  /** How beaten up your vehicle is (from the server), so the prediction drives it as the server does. */
  private wear = wearOf(1, 0);
  /** What the garage's fitted to your car (you.vmods). */
  private mods: CarMods | undefined;
  /** Your mount's wind from the server (0..1; -1: not on a mount). */
  private wind = -1;
  /** Your mount's state from the server (VF.rearing | VF.lame). */
  private mount = 0;
  /** How sharply your mount answers a turn (you.ms; by the mane, less), as the server rides it. */
  private steerK = 1;
  /** Skates on (you.sk: 1 the rinks are ice, 2 roller courts; 0 none): on a rink you skate. */
  private skates = 0;

  private onRoad: (x: number, y: number) => boolean;
  /** A jump, climb, vault, slide or drop under way on foot, and jump held since it set one off. */
  private move: Move | null = null;
  private held = false;

  /** The snow on the streets, as the server last sent it (snapshot `sn`): your car slides on it
   *  just as the server's does. The renderer reads it too. */
  readonly snow: RoadSnow;

  constructor(private world: StaticWorld, private map: CityMap) {
    this.onRoad = (x, y) => map.onRoad(x, y);
    this.snow = new RoadSnow(map.city.segs.length);
  }

  private step(pending: Pending): void {
    const inp = pending.inp;
    const [, mx, my, throttle, steer, , btn] = inp;
    const swim=this.mode===Mode.Foot && !this.move && swimming(this.map,this.body);
    const locked = swim || this.mode !== Mode.Foot || !!this.move || this.stanceLock;
    this.canStand = this.world.headroomAt(this.body.x, this.body.y, this.body.alt) >= pedTop(false) + HEAD_GAP;
    this.pose.crouch = locked ? 0 : stepCrouch(this.pose.crouch, crouchFor(btn) || (shelterRequested(btn, !locked && !this.melee && !this.thrown) && shelterCrouch(btn, coverKind(this.body.x, this.body.y, this.body.alt, inp[5], this.solidLine))), DT, this.canStand);
    this.crouched = this.pose.crouch > 1e-6;
    this.ctl.height = locked ? undefined : pedTop(false) - stanceDrop(this.pose.crouch) + HEAD_GAP;
    if (locked) this.pose = { ...NEUTRAL_POSE };
    const c = this.ctl;
    c.mx = mx; c.my = my; c.throttle = throttle; c.steer = steer;
    c.handbrake = (btn & BTN.handbrake) !== 0;
    // On a mount, Sprint gallops only while it has the wind (the server's word, you.st).
    c.sprint = (btn & BTN.sprint) !== 0 && (this.mode !== Mode.Driver || this.wind !== 0);
    // Your horse rearing won't go; lame, it won't go faster than a trot (as the server holds it).
    if (this.mode === Mode.Driver && this.mount & VF.rearing) { c.throttle = 0; c.steer = 0; c.sprint = false; }
    if (this.mode === Mode.Driver && this.mount & VF.lame) { c.throttle = Math.min(c.throttle, 0.7); c.sprint = false; }
    if (this.mode === Mode.Driver && this.mount & VF.reined) c.sprint = false; // a halter (or the mane): no gallop
    if (this.mode === Mode.Driver && this.steerK !== 1) c.steer *= this.steerK; // by the mane: slow to turn
    c.up = (btn & BTN.up) !== 0;
    c.down = (btn & BTN.down) !== 0;
    const b = this.body;
    if (this.mode === Mode.Driver && this.vtype >= 0) {
      // Its parts as the server fits them (shared/sim/tuning.ts): tires, engine, suspension, and
      // nitrous while the gallop action's held (the bottle as the server last said).
      const spec = driveSpec(VEHICLES[this.vtype], this.mods, (btn & BTN.sprint) !== 0, throttle);
      const at = spec.runners ? trailerCentre(b, spec, this.trailer) : b;
      const surface = this.snow.at(this.map, at.x, at.y);
      // Keep the previous center only for this tick's nearby collision checks.
      // Deep end-of-tick SAT intersections can otherwise eject the driver's
      // car sideways or through the car it just struck.
      const startX = b.x, startY = b.y;
      stepVehicle(b, spec, c, DT, this.world, true, btn & BTN.assist ? this.onRoad : undefined, this.wear, surface, this.live ? this.fenceStrike : undefined);
      if (this.live && this.fenceStrike.runs.length) {
        pending.fence = this.fenceStrike.runs[0];
        this.onFence?.(this.fenceStrike);
      } else if (pending.fence?.down) {
        // Replay sees the opening already. Preserve the original loss without another burst.
        fenceDrag(b);
      }
      // Other vehicles: the same bump the server gives you (shared/sim/dynamic.ts), against a
      // stand-in for the other car (the server moves the real one; we'll see that in a snapshot).
      for (const o of this.obstacles) {
        if (o.id === this.vid || !o.heft) continue;
        const end = { x: b.x, y: b.y, angle: b.angle, hl: spec.length / 2, hw: spec.width / 2 };
        let remaining = 0;
        let h = movingVehicleContact(end, o, b.vx, b.vy, o.vx ?? 0, o.vy ?? 0);
        if (!this.overlapsHeight(o, spec.height)) continue;
        const moveX = b.x - startX, moveY = b.y - startY;
        // Only moving obstacles use the costlier continuous test. At first
        // contact, stop the driver at the incoming face rather than letting
        // a deep overlap's shortest-axis normal flip to an unrelated side.
        if (moveX * moveX + moveY * moveY > .04 * .04 &&
            !vehicleContact({ ...end, x: startX, y: startY }, o)) {
          const first = sweptAgainstMovingVehicle(end, startX, startY, o, DT);
          if (first) {
            const t = Math.max(0, first.t - .0001);
            remaining = (1-t)*DT;
            b.x = startX + moveX * t;
            b.y = startY + moveY * t;
            h = { nx: first.nx, ny: first.ny, depth: .002 };
          }
        }
        if (!h) continue;
        const other = this.other;
        other.alt=o.alt??0; other.skid=other.stalled=undefined;
        other.pitch = other.pitchRate = other.spin = other.roll = other.flight = undefined;
        other.x = o.x; other.y = o.y; other.angle = o.angle; other.vx = o.vx ?? 0; other.vy = o.vy ?? 0; other.av = 0;
        other.x -= other.vx*remaining; other.y -= other.vy*remaining;
        // A local input cannot know the whole authoritative contact island.
        // It predicts first contact and impulse, not a guessed penetration
        // separation that would jump the driver's car or its neighbor.
        // Reconciliation and buffered snapshots own positional corrections.
        const priorVx=b.vx, priorVy=b.vy;
        const impact = bump(b, spec, other, o.heft,
          { ...h, depth: 0 }, floats(spec));
        if (remaining && rollingContact(spec,o.heft)) finishContact(b,spec,remaining,this.world);
        // Persistent overlap is not a new impact. Recording positional-only
        // shoves every prediction tick made a struck vehicle acquire several
        // stacked visual corrections even while both bodies were separating.
        // The server owns contact-island separation; preview only genuine
        // new momentum and a short, speed-tracked positional lead.
        if (this.live && o.id && impact > .1) {
          const now = this.clock();
          const recent = this.kicks.some(k => k.id === o.id && now - k.t0 < 75);
          if (!recent) {
            const time=now-remaining*1000, dx=other.vx-(o.vx??0), dy=other.vy-(o.vy??0);
            const tracked=!!this.contacts && roadBody(spec) && roadBody(o.heft);
            if (tracked) this.contacts!.hit({own:this.vid,target:o.id,car:b,other,spec,nx:h.nx,ny:h.ny,
              impact,dx,dy,hull:armorOf(spec,this.mods)?.hull,ownDx:b.vx-priorVx,ownDy:b.vy-priorVy,time});
            this.kicks.push({tracked,id:o.id,t0:time,vx:o.vx??0,vy:o.vy??0,dvx:dx,dvy:dy,dav:other.av});
          }
        }
      }
      const f = this.furniture;
      if (f && !floats(spec) && !(flies(spec) && b.alt > 1)) {
        // Stopped dead by one (live ticks only: a replay would hear it again).
        f.props.meet(b, spec.length / 2, spec.width / 2, (i) => f.standing(i), (i, a) => f.knock(i, a), true,
          (i, into) => { if (this.live) this.onBlocked(i, into); });
      }
      // Yard hedges hold it up, or it breaks through (shared/world/hedges.ts, as the server's
      // systems/hedges.ts): a break shows at once (live ticks only).
      if (!floats(spec) && !(flies(spec) && b.alt > 1)) {
        this.world.hedges.meet(b, spec, DT, (hit) => { if (hit.broke && this.live) this.hedges?.broke(hit.i); }, this.live);
      }
      // A rig's trailer is predicted with the cab, so it answers the steering without lag, pushes
      // and pulls on it, and stops or drags it against a wall the way the server does
      // (shared/sim/trailer.ts), on the pack's own spec as the server runs it.
      this.trailer = spec.trailer ? stepTrailer(b, VEHICLES[this.vtype], this.trailer, DT, this.world,
        { motion: this.trailerMotion, braking: trailerBraking(b, c), surface }).angle : b.angle;
    } else if (!this.footMove(inp)) {
      // On a rink in skates: gliding, as the server skates you (server systems/rinks.ts, movement.ts).
      if (this.skates && b.alt <= ROOF_MIN && rinkAt(this.map.city, b.x, b.y)) stepSkate(b, c, RINK.skate, this.skates === 1, DT, this.world);
      else {
        const pace=footPace(PEDS[PLAYER_ARCHETYPE].runSpeed,c.sprint,(btn & BTN.steady)!==0,this.crouched);
        stepFoot(b,c,waterPace(this.map,b,pace,c.sprint),DT,this.world,false);
      }
      blockBy(b, { r: PED_RADIUS }, this.obstacles.filter(o => this.overlapsHeight(o, c.height ?? pedTop(false))));
      limitSwimmer(this.map,b);
      stepDive(b,b.alt<=.3?depthAt(this.map,b.x,b.y):0,swim && !!(btn & BTN.crouch),swim && !!(btn & BTN.jump),DT);
    }
    if(swim)this.coverState=0;
    else this.leanStep(inp);
  }

  private overlapsHeight(o: Obb, height: number): boolean {
    const b = this.body, foot = this.world.groundAt(b.x, b.y) + b.alt;
    const other = this.world.groundAt(o.x, o.y) + (o.alt ?? 0);
    return foot < other + (o.h ?? 2) && other < foot + height;
  }

  private leanStep(inp: InputMsg): void {
    const b = this.body;
    const buttons = this.thrown ? inp[6] & ~BTN.cover : inp[6];
    const out = stepCover(this.pose, DT, buttons, this.mode === Mode.Foot && !this.move && !this.stanceLock && !this.melee,
      b.x, b.y, b.alt, inp[5], this.solidLine);
    this.pose = out.pose; this.coverState = out.state;
  }
  private solidLine = (x: number, y: number, z: number, bx: number, by: number): boolean => {
    const ground = this.world.groundAt(x, y), dx = bx - x, dy = by - y;
    if (wallHit(this.world, x, y, z + ground, dx, dy, 0) !== null) return true;
    return this.obstacles.some(o => { const bottom = this.world.groundAt(o.x, o.y) + (o.alt ?? 0);
      return hitBox(x, y, z + ground, dx, dy, 0, o, bottom, bottom + (o.h ?? 2)) !== null; });
  };

  /** On foot, the jump button (shared/sim/parkour.ts, as the server's systems/parkour.ts runs it): on
   *  with a move under way, or into one on a fresh press. True while one is (no walking this tick). */
  private footMove(inp: InputMsg): boolean {
    const jump = (inp[6] & BTN.jump) !== 0 && this.canStand && !this.crouched;
    if (!jump) this.held = false;
    if (!this.move) {
      if (!jump || this.held || (this.body.alt<=.3 && depthAt(this.map,this.body.x,this.body.y)>=SWIM_DEPTH)) return false;
      this.held = true;
      // Guarding with a melee weapon (Aim held), it's a dodge, as the server's players.ts makes it.
      const dodge = this.melee && (inp[6] & BTN.aim) !== 0;
      this.move = planPress(this.world, this.body, inp[1], inp[2], inp[5], (x, y) => this.map.isWater(x, y), this.obstacles, dodge);
    }
    if (stepMove(this.body, this.move, DT, this.world, false)) this.move = null;
    return true;
  }

  /** Your move now, and how far in it's drawn at `alpha` of the way from the last tick to this one. */
  moveNow(alpha: number): { m: Move | null; t: number } {
    const m = this.active && this.mode === Mode.Foot ? this.move : null;
    return { m, t: m ? Math.max(0, m.t - DT * (1 - alpha)) : 0 };
  }

  /** Runs one local tick with this input. */
  apply(inp: InputMsg): void {
    if (!this.active) return;
    copyBody(this.prev, this.body);
    this.prevTrailer = this.trailer;
    this.prevPose = { ...this.pose };
    // vehicleObstacles returns a fresh, immutable set for each input. Reuse
    // that set during replay so a passing car cannot hit us retroactively.
    // Preserve the struck body's momentum until snapshots actually show it.
    // A timer alone can expire one packet early, causing a second collision
    // against the same apparently stationary bumper. Keep replay inputs frozen.
    if (this.kicks.length && this.mode === Mode.Driver) {
      const now = this.clock();
      this.obstacles = this.obstacles.map(o => {
        let i = this.kicks.length-1;
        while (i>=0 && this.kicks[i].id!==o.id) i--;
        const k = this.kicks[i];
        if (!k) return o;
        const age = Math.max(0,(now-k.t0)/1000);
        if (age>this.contactLag+2*DT) return o;
        const vx=o.vx??0, vy=o.vy??0;
        const already=((vx-k.vx)*k.dvx+(vy-k.vy)*k.dvy)/Math.max(.01,k.dvx*k.dvx+k.dvy*k.dvy);
        const missing=Math.max(0,Math.exp(-age/KICK_FADE)-Math.max(0,already));
        return {...o,vx:vx+missing*k.dvx,vy:vy+missing*k.dvy};
      });
    }
    const pending = { seq: inp[0], inp, held: this.held, obstacles: this.obstacles };
    this.pending.push(pending);
    if (this.pending.length > INPUT_HISTORY) this.pending.shift();
    this.live = true;
    this.step(pending);
    this.live = false;
  }

  /** How far each vehicle you've just hit should be drawn from where the snapshots have it: the
   *  push and the speed your hit gave it, over the time (`lag`, s: the interpolation delay and the
   *  round trip) before the snapshots show it themselves; then it hands back to them. */
  kickOffsets(now: number, lag: number): Map<number, { dx: number; dy: number; da: number; vx: number; vy: number }> {
    const out = new Map<number, { dx: number; dy: number; da: number; vx: number; vy: number }>();

    this.kicks = this.kicks.filter((k) => (now - k.t0) / 1000 < lag + (k.tracked ? 2*DT : KICK_FADE * 4));
    for (const k of this.kicks) {
      if (k.tracked) continue;
      const age = (now - k.t0) / 1000;
      // The way it's gone since the hit, less what the snapshots already show (from `lag` ago).
      const moved = impactTravel(age, lag);
      // A kick has only momentum: no speculative overlap displacement.
      // Integrating its velocity produces a continuous drawn trajectory.
      const o = out.get(k.id) ?? { dx: 0, dy: 0, da: 0, vx: 0, vy: 0 };
      o.dx += k.dvx * moved;
      o.dy += k.dvy * moved;
      // The struck car starts turning before its next snapshot; retain the
      // same decay as the translational speed so the visual pose hands over.
      o.da += k.dav * moved;
      // Momentum is present at first contact, including the next input
      // tick before a server snapshot has arrived.
      const lead = age < lag ? Math.exp(-Math.max(0,age)/KICK_FADE) : 0;
      o.vx += k.dvx * lead;
      o.vy += k.dvy * lead;
      out.set(k.id, o);
    }
    return out;
  }

  reconcile(you: YouState, ack: number): void {
    this.pulled = 0;
    const predictable = you.mode === Mode.Foot || you.mode === Mode.Driver;
    const changed = you.mode !== this.mode || you.vt !== this.vtype || !this.active;
    this.mode = you.mode;
    this.vtype = you.vt;
    this.vid = you.vid;
    this.wear = wearOf(you.vhp, you.vid, you.vparts ? unpackParts(you.vparts) : undefined);
    this.mods = you.vmods;
    this.wind = you.st;
    this.mount = you.ml;
    this.ctl.pace = you.mp; // its gallop under its saddle (shared/tack.ts), as the server rides it
    this.steerK = you.ms ?? 1;
    this.skates = you.sk ?? 0;
    this.coverState = you.cv ?? 0;
    this.crouched = !!you.crouch && you.mode === Mode.Foot;
    this.pose = you.mode !== Mode.Foot ? { ...NEUTRAL_POSE } : you.pose
      ? { crouch: you.pose[0], side: you.pose[1], hug: you.pose[2] } : { ...NEUTRAL_POSE, crouch: Number(this.crouched) };
    this.stanceLock = !!you.stanceLock || !!you.down || you.hp <= 0;
    if (changed || !predictable) this.kicks.length=0;
    if (!predictable) { this.active = false; this.pending.length = 0; return; }
    const [x, y, angle, vx, vy, av, alt, trailer, skid] = you.body;
    const beforeX = this.body.x, beforeY = this.body.y;
    const b = this.body;
    b.x = x; b.y = y; b.angle = angle; b.vx = vx; b.vy = vy; b.av = av; b.alt = alt; b.skid = skid ?? 0;
    // A snowmobile's jump and the depth it last rode on (shared/sim/sled.ts).
    b.dive = you.dive;
    b.stalled = you.stalled;
    b.payload = you.payload; b.flight = you.flight; b.pitch = you.attitude?.[0]; b.pitchRate = you.attitude?.[1]; b.roll = you.roll?.[0]; b.spin = you.roll?.[1]; b.landing = b.frameSide = undefined;
    b.crashed = undefined;
    b.vz = you.climbRate ?? you.sl?.[0] ?? 0; b.bed = you.sl && you.sl[1] >= 0 ? you.sl[1] : undefined;
    this.trailer = trailer ?? angle;
    const [, , , , , , , , , rate, tvx, tvy] = you.body;
    this.trailerMotion = { rate: rate ?? 0, vx: tvx ?? 0, vy: tvy ?? 0, at: rate === undefined ? NaN : this.trailer };
    this.pending = this.pending.filter((p) => p.seq > ack);
    // The server's move as of that input (exact), and replayed on from there.
    this.move = you.mv ? moveFromWire(you.mv) : null;
    if (this.pending.length) this.held = this.pending[0].held;
    const current = this.obstacles;
    for (const p of this.pending) {
      this.obstacles = p.obstacles;
      this.step(p);
    }
    this.obstacles = current;
    if (changed) {
      this.active = true;
      copyBody(this.prev, b);
      this.prevTrailer = this.trailer;
      this.prevPose = { ...this.pose };
      this.errX = 0; this.errY = 0;
      return;
    }
    const ex = beforeX - b.x, ey = beforeY - b.y;
    this.pulled = Math.hypot(ex, ey);
    if (this.pulled > 6) { this.errX = 0; this.errY = 0; copyBody(this.prev, b); return; }
    this.errX += ex; this.errY += ey;
    this.prev.x -= ex; this.prev.y -= ey;
  }

  decay(dt: number): void {
    const k = Math.exp(-dt * 10);
    this.errX *= k; this.errY *= k;
  }
}
