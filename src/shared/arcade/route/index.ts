// PAPER ROUTE, the arcade's delivery run (its numbers are the user's Paper Route's, in data.ts; its
// look: client/arcade/route.ts). Seen from above, a bike rides up a street at dawn with a bag of
// papers, Monday to Sunday. Our own twist: houses line both sides and the bike works both at once,
// A throwing left and B right. A paper in a subscriber's mailbox is worth most, on the doorstep
// less; a subscriber missed or with a window broken cancels, a day without either wins one more.
// Past the finish, a training course of targets, ramps and cones. Three falls and it's over, or no
// subscribers left.
import { type ArcadeGame, rand, STEP } from '../types';
import { BIKE, DAYS, LIVES, mirror, OBSTACLES, PAPERS, SCORE, STREET, THROW } from './data';
import { routeDemo } from './demo';
import { hits, stepHazard, struck } from './hazards';
import { BONUS_S1, FINISH, layHazards, layHouses, layThings, type Hazard, type House, type Thing } from './street';

/** How far a paper flies across the street (m), and the bike's reach across both sides. */
export const PAPER_RANGE = 16;
const FLIGHT = PAPER_RANGE / THROW.side;
export const JUMP = 0.78;
export const bikeHeight = (air: number) => 8 * air * (JUMP - air);
const obstacleHeight = (type: string) => OBSTACLES[type].box ? 1.6 : type === 'jogger' ? 1.7 : type === 'cone' ? 0.4 : 0.8;
export const RIDE_MIN = STREET.rideMin, RIDE_MAX = mirror(STREET.rideMin);
/** Steps the day's name shows before the ride, and the tally after. */
const INTRO = 100, TALLY = 240;

export interface Paper { z: number; launch: number; x: number; s: number; vx: number; vs: number; t: number; side: 0 | 1 }
export interface Pop { x: number; s: number; text: string; t: number }
export interface RouteState {
  rng: number; t: number; day: number; lives: number; score: number; papers: number;
  phase: 'intro' | 'ride' | 'bonus' | 'tally'; timer: number;
  /** The bike: across, along, its speed, its sideways speed; seconds left down, unhittable, in the air. */
  x: number; s: number; v: number; xv: number; crash: number; grace: number; air: number;
  cool: number; aWas: boolean; bWas: boolean;
  houses: House[]; hazards: Hazard[]; things: Thing[]; flying: Paper[];
  landed: { x: number; s: number }[]; pops: Pop[];
  tally: { kept: number; lost: number; perfect: boolean } | null;
  week: { kept: number; lost: number; perfect: boolean; score: number }[];
  over: boolean;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const pop = (s: RouteState, x: number, at: number, text: string) => s.pops.push({ x, s: at, text, t: 1 });
function add(s: RouteState, pts: number, x: number, at: number): void {
  if (pts <= 0) return;
  s.score += pts;
  pop(s, x, at, String(pts));
}

/** The next morning: a new day's hazards and bundles, the same houses, a full bag. */
function nextDay(s: RouteState): void {
  s.day++;
  for (const h of s.houses) { h.got = 0; h.broken = false; }
  s.hazards = layHazards(() => rand(s), s.day);
  s.things = layThings();
  Object.assign(s, { x: STREET.laneLine, s: 0, v: 0, xv: 0, crash: 0, grace: 0, air: 0, cool: 0, papers: PAPERS.start });
  s.flying = []; s.landed = []; s.pops = []; s.tally = null;
  s.phase = 'intro'; s.timer = INTRO;
}

/** The day's done: who kept their paper, who canceled; a perfect day wins a new subscriber. */
function endDay(s: RouteState): void {
  let kept = 0, lost = 0;
  for (const h of s.houses) if (h.sub) { if (h.got && !h.broken) kept++; else { h.sub = false; lost++; } }
  const perfect = lost === 0 && kept > 0;
  s.score += kept * SCORE.perSubscriber;
  if (perfect) {
    s.score += SCORE.perfectDay;
    const free = s.houses.filter((h) => !h.sub);
    if (free.length) free[Math.floor(rand(s) * free.length)].sub = true;
  }
  s.tally = { kept, lost, perfect };
  s.week.push({ ...s.tally, score: s.score });
  s.phase = 'tally'; s.timer = s.day === DAYS.length - 1 ? 600 : TALLY;
}

function crash(s: RouteState): void {
  s.crash = BIKE.crashTime; s.v = 0; s.xv = 0;
  // A fall on the training course just ends it.
  if (s.phase !== 'bonus') s.lives--;
}

/** The house on side `side` whose lot spans `at`, if any. */
const houseAt = (s: RouteState, side: number, at: number) => s.houses.find((h) => h.side === side && at >= h.s0 && at <= h.s1);

/** A paper's flight this step: true when it's come down. */
function fly(s: RouteState, p: Paper, dt: number): boolean {
  const l0 = p.side ? mirror(p.x) : p.x;
  p.x += p.vx * dt; p.s += p.vs * dt; p.t += dt;
  const u = Math.min(1, p.t / FLIGHT);
  p.z = (1 - u) * (p.launch + 5 * u);
  const l1 = p.side ? mirror(p.x) : p.x;
  for (const h of s.hazards) {
    if (h.stun > 0 || p.z > obstacleHeight(h.type)) continue;
    const pts = struck(h, p.x, p.s);
    if (pts >= 0) { add(s, pts, p.x, p.s); return true; }
  }
  for (const t of s.things) if (t.kind === 'target' && !t.done && Math.abs(t.x - p.x) < 0.7 && Math.abs(t.s - p.s) < 0.7) {
    t.done = true; add(s, SCORE.target, t.x, t.s); return true;
  }
  const h = houseAt(s, p.side, p.s);
  if (h && l0 > STREET.mailbox && l1 <= STREET.mailbox && h.sub && !h.got && !h.broken && Math.abs(p.s - h.box) < 0.6) {
    h.got = 2; add(s, SCORE.mailbox, p.x, p.s); return true;
  }
  if (h && l0 > STREET.porch && l1 <= STREET.porch && Math.abs(p.s - h.door) < 1.2) {
    if (h.sub && !h.got && !h.broken) { h.got = 1; add(s, SCORE.doorstep, p.x, p.s); }
    return true;
  }
  if (h && l1 <= STREET.front) {
    if (!h.broken) {
      h.broken = true;
      if (h.sub) pop(s, p.x, p.s, 'CANCEL'); else add(s, SCORE.window, p.x, p.s);
    }
    return true;
  }
  return p.z <= 0;
}

function ride(s: RouteState, input: { x: number; y: number; a: boolean; b: boolean }): void {
  const dt = STEP;
  if (s.crash > 0) {
    s.crash -= dt;
    if (s.crash <= 0) {
      if (s.lives <= 0) { s.over = true; return; }
      s.grace = BIKE.graceTime;
      if (s.phase === 'bonus') { endDay(s); return; }
    }
  } else {
    const want = BIKE.cruise - input.y * (input.y < 0 ? BIKE.fast - BIKE.cruise : BIKE.cruise - BIKE.slow);
    s.v += clamp(want - s.v, -BIKE.accel * dt, BIKE.accel * dt);
    s.xv += (input.x * BIKE.steer - s.xv) * Math.min(1, BIKE.steerResponse * dt);
    s.x = clamp(s.x + s.xv * dt, RIDE_MIN, RIDE_MAX);
    s.s += s.v * dt;
    s.grace = Math.max(0, s.grace - dt);
    s.air = Math.max(0, s.air - dt);
    s.cool -= dt;
    const a = input.a && !s.aWas, b = input.b && !s.bWas;
    if (input.a && input.b && (a || b)) {
      if (!s.air) s.air = JUMP;
    } else if ((a || b) && s.cool <= 0 && s.papers > 0) {
      const side = a ? 0 : 1;
      const launch = 1 + bikeHeight(s.air);
      s.flying.push({ launch, z: launch, x: s.x, s: s.s, vx: side ? THROW.side : -THROW.side, vs: s.v * THROW.carry, t: 0, side });
      s.papers--; s.cool = THROW.cooldown;
    }
  }
  s.aWas = input.a; s.bWas = input.b;
  for (const h of s.hazards) if (Math.abs(h.s - s.s) < 90) stepHazard(h, dt, s.x, s.s, s.v);
  s.flying = s.flying.filter((p) => {
    if (!fly(s, p, dt)) return true;
    s.landed.push({ x: p.x, s: p.s });
    if (s.landed.length > 40) s.landed.shift();
    return false;
  });
  if (s.crash > 0) return;
  for (const t of s.things) {
    if (t.done || Math.abs(t.s - s.s) > 1.5) continue;
    const d = Math.hypot(t.x - s.x, t.s - s.s);
    if (t.kind === 'bundle' && !s.air && d < 1.2) { t.done = true; s.papers = Math.min(PAPERS.max, s.papers + PAPERS.bundle); add(s, SCORE.bundle, t.x, t.s); }
    else if (t.kind === 'ramp' && !s.air && Math.abs(t.x - s.x) < 1 && Math.abs(t.s - s.s) < 0.6) { t.done = true; s.air = JUMP; add(s, SCORE.ramp, t.x, t.s); }
    else if (t.kind === 'cone' && bikeHeight(s.air) < 0.4 && s.grace <= 0 && d < 0.25 + BIKE.radius) { t.done = true; crash(s); return; }
  }
  if (s.grace <= 0 && s.hazards.some((h) => bikeHeight(s.air) < obstacleHeight(h.type) && hits(h, s.x, s.s, BIKE.radius))) { crash(s); return; }
  if (s.phase === 'ride' && s.s >= FINISH) { s.phase = 'bonus'; pop(s, s.x, s.s + 6, 'TRAINING COURSE'); }
  else if (s.phase === 'bonus' && s.s >= BONUS_S1) { add(s, SCORE.bonusFinish, s.x, s.s); endDay(s); }
}

export const ROUTE: ArcadeGame<RouteState> = {
  id: 'route',
  name: 'PAPER ROUTE',
  genre: 'Delivery run',
  colors: { main: '#e9b44c', accent: '#2f5d7c' },
  howTo: ['STICK: STEER, UP FASTER, DOWN SLOWER', 'A: THROW LEFT    B: THROW RIGHT', 'C OR BOTH BUTTONS TO JUMP', 'MAILBOX 250  DOORSTEP 100'],
  w: 240, h: 320,
  maxPerSec: 500,
  seed: [['INK', 60000], ['BAG', 45000], ['SUN', 34000], ['DOG', 26000], ['MRS', 20000], ['RTE', 15000], ['BOX', 11000], ['AMY', 8000], ['TOM', 5000], ['JOE', 2500]],
  start(seed) {
    const s = {
      rng: seed | 0, t: 0, day: -1, lives: LIVES, score: 0, papers: 0, phase: 'intro', timer: 0,
      x: 0, s: 0, v: 0, xv: 0, crash: 0, grace: 0, air: 0, cool: 0, aWas: false, bWas: false,
      houses: [], hazards: [], things: [], flying: [], landed: [], pops: [], week: [], tally: null, over: false,
    } as RouteState;
    s.houses = layHouses(() => rand(s));
    nextDay(s);
    return s;
  },
  step(s, input) {
    if (s.over) return;
    s.t++;
    for (const p of s.pops) p.t -= STEP;
    s.pops = s.pops.filter((p) => p.t > 0);
    if (s.phase === 'intro') { if (--s.timer <= 0) s.phase = 'ride'; s.aWas = input.a; s.bWas = input.b; return; }
    if (s.phase === 'tally') {
      if (--s.timer > 0) return;
      if (s.day === DAYS.length - 1 || !s.houses.some((h) => h.sub)) { s.over = true; return; }
      nextDay(s);
      return;
    }
    ride(s, input);
  },
  over: (s) => s.over,
  score: (s) => s.score,
  demo: routeDemo,
};
