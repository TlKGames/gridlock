// Doorstep orders hold the selected address until pickup or refund. The original Find me
// option follows the buyer and has its own vehicle and inventory timers.
// Ordering by phone (ServiceSpec.rovers.shop: Bayhaven's Swiftbox app; client hud/phoneOrders.ts):
// pick something off the app, pay its price and the delivery fee (cash first, then the bank), and a
// robot rolls out of sight with it in its lid and comes to wherever you are on foot, the way anyone
// walking would (ai/commute.ts), keeping after you if you move. Reach you and it hands it over: it's
// yours, bought (kept through death and busts). Your pockets too full for it, it's never dropped: it
// says so, keeps it and stays with you till you make room, and after a while gives up and refunds
// you. Robbed or wrecked on the way, or gone, and the firm texts you and refunds you (unless the one
// who broke it open was you: it's yours then). In a vehicle it can't hand over: it asks you to step
// out, and after a while gives up and refunds you. Leave the game with it still out and you're
// refunded on the way out. Stood stuck on its way (a parked car and a crowd across the sidewalk), it
// goes round, out to the side and on, and tries again from there; an order that still can't arrive
// (a spot it can't find its way to, a cell) is given up and refunded after a while. One order at a
// time; the app is told while one's out (S2C orderOut).
import { dist } from '../../../shared/math';
import { deliveryProduct, orderShop as shopOf, type OrderCounter } from '../../../shared/delivery';
import { deliveryCounter } from '../items/shop';
import { ITEMS, itemIndex } from '../../../shared/packs';
import { HOME_HANDOFF_SECONDS, Mode, type S2C } from '../../../shared/protocol';
import { PED_RADIUS } from '../../../shared/sim/physics';
import { footDestination, footSteps, interruptCommute, resumeRoute, type Waypoint } from '../ai/commute';
import { roomAt } from '../ai/doors';
import { setTask } from '../ai/tasks';
import type { Ped, Player } from '../entities';
import { carried, stowItem } from '../items/gear';
import { textTo } from '../missions/cell';
import type { World } from '../world';
import { roverSays } from './roverTalk';
import type { HousingMarket } from '../housing';
import { clearApproach, deliveryStop, type HomeStop } from './roverHomes';
import { nearbyDoors, endErrand, launchErrand, outsideRoverArea, roverCargo, roverOpen, roverOpenedBy } from './rovers';

/** How near it hands over (m); how far you move before it's set a new course for you (m), and how
 *  often at most it does (s); how far off it looks for a door to head for first (m). */
const HAND = 2.2, MOVED = 8, REPLAN = 3, NEAR_DOOR = 80;
/** How near it's come before it asks you out of your vehicle (m); how long in one at a stretch
 *  before it gives up (s). */
const ASK = 25, CAR_WAIT = 180;
/** It gives up and you're refunded: this long after the order however it's going (s), or after this
 *  long free to come for you (s) without getting PROGRESS m nearer (you moving off starts that over;
 *  time it's fleeing, in a fight or knocked down, or you're dead or in a vehicle, doesn't count). */
const MAX_ORDER = 600, STUCK = 180, PROGRESS = 5;
/** Free to come for you but standing this long (s) within STILL m of one spot (a car parked across
 *  the sidewalk and a crowd round it, say), it goes round, by the road if need be: out to the side up
 *  to SIDE m (farther each time), then on up to AHEAD m, each leg for up to ASIDE s, then sets a new
 *  course from there. */
const STALL = 12, STILL = 1.5, SIDE = 6, AHEAD = 12, ASIDE = 12;
/** It reaches you with your pockets too full for the order: it says so once and stays with you, and
 *  hands it over once it fits; after this long (s) it gives up and you're refunded. */
const FULL_WAIT = 90, KEEP_BY = 15;

/** `placed`: when it was ordered; `best`: the nearest it's come, and `stuck` how long (s) it's been
 *  free to come since; `last`: the last tick it was looked at; `pid`: your ped then (a new one after
 *  a death or a bust), and `fresh`: you're back with a new one and it's to set off for you whatever
 *  it's doing; `car`: since when you've been in a vehicle (cleared on foot); `asked`: it's asked you
 *  out; `spot` where it's been standing and `idle` how long (s), `sides` how often it's gone round,
 *  `aside` till when it's on a leg of its way round now, `then` the second leg's end, `ahead` the
 *  route it was on (picked up again once round), and `round` where it stood (how near it's come
 *  counts from there on, if it got away); `full`: since when it's been with you and the order hasn't
 *  fit on you. */
interface Order {
  robot: number; item: string; price: number; to?: { x: number; y: number }; at: number;
  placed: number; best: number; stuck: number; last: number; pid: number; fresh?: boolean; car?: number; asked?: boolean;
  spot?: { x: number; y: number }; idle: number; sides: number; aside?: number; then?: { x: number; y: number };
  ahead?: Waypoint[]; round?: { x: number; y: number };
  full?: number; home?: HomeStop; arrived?: number;
}
/** Each world's orders, by who placed them: the player, not their ped, so an order follows them
 *  through a death or a bust (respawning gives them a new ped). */
const books = new WeakMap<World, Map<Player, Order>>();
const ordersOf = (w: World): Map<Player, Order> => {
  let m = books.get(w);
  if (!m) books.set(w, (m = new Map()));
  return m;
};

const nameOf = (id: string) => (ITEMS[itemIndex(id)]?.name ?? id).toLowerCase();
/** The app's told: an order's out with `robot`, or (''), it's over. */
const tellApp = (pl: Player, robot: string, destination?: string, waiting?: boolean) => pl.send({ t: 'orderOut', robot, destination, waiting } satisfies S2C);

/** An order's over: off the book, its robot back on its rounds, the app free again. */
function close(w: World, pl: Player, robot: Ped | undefined): void {
  ordersOf(w).delete(pl);
  letGo(w, robot);
  tellApp(pl, '');
}

/** Its robot's off the errand: back on its rounds, or, wrecked, left to be cleared like any other. */
function letGo(w: World, robot: Ped | undefined): void {
  if (robot?.dead) robot.persistent = false;
  else if (robot) endErrand(w, robot);
}

/** Where `pl`'s order's robot is while it's on its way (for their map, systems/snapshot.ts); null once
 *  it's handed over, refunded or wrecked. */
export function orderComing(w: World, pl: Player): { x: number; y: number } | null {
  const o = ordersOf(w).get(pl), robot = o && w.peds.get(o.robot);
  return robot && !robot.dead ? robot.body : null;
}

/** `pl` is leaving the game with an order still out: refunded to the bank before they're saved. */
export function cancelOrder(w: World, pl: Player): void {
  const o = ordersOf(w).get(pl);
  if (!o) return;
  ordersOf(w).delete(pl);
  const robot = w.peds.get(o.robot);
  if (!collected(pl, robot)) pl.bank += o.price;
  letGo(w, robot);
}

/** Shared checkout for phone and counter orders. Validate everything before dispatch and payment. */
export function orderRover(w: World, pl: Player, id: string, homeId?: string, market?: HousingMarket, counter?: OrderCounter): string | null {
  const shop = shopOf(), p = w.peds.get(pl.pid);
  if (!shop) return 'Nothing to order here.';
  if (!p || p.dead || pl.mode >= Mode.Dead) return 'Not now.';
  const at = counter === undefined ? undefined : deliveryCounter(w, pl, counter);
  if (typeof at === 'string') return at;
  if (at && !homeId) return 'Choose a home for counter delivery.';
  const spec = deliveryProduct(id, at?.tag, shop);
  if (!spec) return at ? 'Not available for delivery here.' : 'Not on the app.';
  if (ordersOf(w).has(pl)) return 'You already have an order on its way.';
  const price = spec.total;
  if (pl.cash + pl.bank < price) return 'Not enough money.';
  const home = homeId === undefined ? undefined : deliveryStop(w, pl, market, homeId);
  if (homeId !== undefined && !home) return 'Home unavailable or entrance blocked. Choose another destination.';
  const pos = home ?? w.pedPos(p);
  if (outsideRoverArea(w, pos.x, pos.y)) return 'Robot delivery ends at the suburbs.';
  const robot = launchErrand(w, pos.x, pos.y, id, pl.pid);
  if (!robot) return 'No robot free just now. Try again in a moment.';
  const fromCash = Math.min(pl.cash, price);
  pl.cash -= fromCash;
  pl.bank -= price - fromCash;
  w.notify('money', `${shop.app} · ${spec.name} · -$${price}`, pl);
  ordersOf(w).set(pl, { robot: robot.id, item: id, home, price, at: -REPLAN, placed: w.time, best: Infinity, stuck: 0, last: w.time, pid: pl.pid, idle: 0, sides: 0 });
  textTo(pl, shop.app, home
    ? `Your ${nameOf(id)} is going to ${home.label}. Meet the robot outside within ${HOME_HANDOFF_SECONDS}s of arrival.`
    : shop.placed.replace('{item}', nameOf(id)).replace('{robot}', robot.npcName ?? 'a robot'));
  tellApp(pl, robot.npcName ?? 'a robot', home?.label);
  return null;
}

/** Sets it off toward `to`: by the street to the door nearest you, then over to where you stand. */
function steer(w: World, robot: Ped, to: { x: number; y: number }, lotId?: number): void {
  let best: { id: number; d: number } | undefined;
  if (lotId !== undefined) best = { id: lotId, d: 0 };
  else for (const { lot, x, y } of nearbyDoors(w.city, to.x, to.y)) {
    const d = dist(x, y, to.x, to.y);
    if (d < NEAR_DOOR && (!best || d < best.d)) best = { id: lot.id, d };
  }
  interruptCommute(robot);
  delete robot.commute;
  robot.ai!.post = null;
  if (best) robot.commute = { ...footDestination(w, best.id), entrance: { x: to.x, y: to.y }, indoors: false };
  setTask(robot, 'wander');
}

/** Room for it at (x, y): no water, wall or room indoors, no car on the ground, nobody on foot. */
function roomFor(w: World, robot: Ped, x: number, y: number): boolean {
  if (w.map.isWater(x, y) || w.statics.resolveCircle({ x, y }, PED_RADIUS) || roomAt(w, x, y)) return false;
  let taken = false;
  w.vehiclesNear(x, y, 6, (v) => { if (v.body.alt < 2 && dist(x, y, v.body.x, v.body.y) < v.spec.length / 2 + 0.7) taken = true; });
  if (!taken) w.pedsNear(x, y, 0.9, (o) => { if (o !== robot && !o.dead && !o.vehicle) taken = true; });
  return !taken;
}

/** How far (m, by halves, up to `max`) it could go straight from (x, y) along (c, s) with room. */
function reach(w: World, robot: Ped, x: number, y: number, c: number, s: number, max: number): number {
  let r = 0;
  while (r + 0.5 <= max && roomFor(w, robot, x + c * (r + 0.5), y + s * (r + 0.5))) r += 0.5;
  return r;
}

type Point = { x: number; y: number };
/** It's stood stuck: off round what's in its way, by the road if need be, in two straight legs with
 *  room all the way (no car, nobody, no wall): out to one side, up to SIDE m for the `n`th time
 *  (farther each time, up to three), then on the way it was headed up to AHEAD m: the pair that gets
 *  it farthest on. The way it was headed is toward the next of the `steps` on its route (standing
 *  stuck, it may face anywhere), or failing that its aim. Null if there's no way on at all. */
function wayRound(w: World, robot: Ped, n: number, steps: Waypoint[]): { first: Point; then: Point } | null {
  const b = robot.body, next = steps[0], out = SIDE * Math.min(n, 3);
  const ahead = next && dist(next.x, next.y, b.x, b.y) > 1 ? Math.atan2(next.y - b.y, next.x - b.x) : robot.aim;
  const h = { x: Math.cos(ahead), y: Math.sin(ahead) };
  let best: { first: Point; then: Point; score: number } | undefined;
  for (let k = 0; k < 16; k++) {
    const a = ahead + (k / 16) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const most = reach(w, robot, b.x, b.y, c, s, out);
    for (let r = 1; r <= most; r += 1) {
      const first = { x: b.x + c * r, y: b.y + s * r };
      const on = reach(w, robot, first.x, first.y, h.x, h.y, AHEAD);
      const then = { x: first.x + h.x * on, y: first.y + h.y * on };
      // How far on it gets, less a little for the way out to the side.
      const score = (then.x - b.x) * h.x + (then.y - b.y) * h.y - r * 0.25;
      if (!best || score > best.score) best = { first, then, score };
    }
  }
  return best && best.score >= 2 ? { first: best.first, then: best.then } : null;
}

/** Back on the route it was on, from the first of its `steps` it hasn't already passed. */
function pickUp(robot: Ped, steps: Waypoint[]): void {
  const b = robot.body;
  while (steps.length > 1 && dist(b.x, b.y, steps[1].x, steps[1].y) < dist(steps[0].x, steps[0].y, steps[1].x, steps[1].y)) steps.shift();
  robot.ai!.post = null;
  setTask(robot, 'wander');
  resumeRoute(robot, steps, false);
}

/** Sets it walking straight to `at`, off its course. */
function walkTo(robot: Ped, at: Point): void {
  interruptCommute(robot);
  robot.ai!.post = { x: at.x, y: at.y, angle: robot.body.angle, doing: 'Finding a way round', straight: true };
  setTask(robot, 'stand');
}

function collected(pl: Player, robot?: Ped): boolean {
  return !!robot && roverOpen(robot) && roverOpenedBy(robot) === pl.pid;
}

// A sale followed by a buyback between population ticks still ends this delivery.
export function vacateOrders(w: World, key: string, id: string): void {
  for (const [pl, o] of ordersOf(w)) {
    if (pl.ownerKey === key && o.home?.id === id) refundHome(w, pl, o, 'Home changed.');
  }
}

function refundHome(w: World, pl: Player, o: Order, why: string): void {
  const robot = w.peds.get(o.robot);
  if (!collected(pl, robot)) {
    pl.bank += o.price;
    textTo(pl, shopOf()!.app, why + ' $' + o.price + ' refunded to your bank.');
  }
  close(w, pl, robot);
}

/** Each population tick, route to the buyer or their chosen doorstep and settle one order. */
export function runOrders(w: World): void {
  const book = ordersOf(w), shop = shopOf();
  if (!shop) return;
  for (const [pl, o] of book) {
    const robot = w.peds.get(o.robot);
    // (Gone without leaving properly: a leaving player's refunded on the way out, cancelOrder.)
    if (w.players.get(pl.id) !== pl) { book.delete(pl); letGo(w, robot); continue; }
    const dt = w.time - o.last;
    o.last = w.time;
    // Out too long, or getting no nearer (it can't find its way to you, or you're in a cell): it
    // gives up, as if it were lost.
    const you = w.peds.get(pl.pid), pos = you && w.pedPos(you);
    const gaveUp = (!o.home && pos && outsideRoverArea(w, pos.x, pos.y)) ||
      (o.arrived === undefined && (w.time - o.placed >= MAX_ORDER || o.stuck >= STUCK));
    if (gaveUp || !robot || robot.dead || roverOpen(robot) || roverCargo(robot) !== o.item) {
      // Broken open by whoever ordered it: it's theirs already (out of its lid), so no refund.
      const own = collected(pl, robot);
      if (!own) pl.bank += o.price;
      textTo(pl, shop.app, (own ? shop.opened : o.full !== undefined ? shop.full : shop.lost).replace('{item}', nameOf(o.item)));
      close(w, pl, robot);
      continue;
    }
    const home = o.home;
    if (home && !home.valid()) { refundHome(w, pl, o, 'Home changed.'); continue; }
    if (home && o.arrived !== undefined && w.time - o.arrived >= HOME_HANDOFF_SECONDS) {
      refundHome(w, pl, o, 'Missed the handoff.'); continue;
    }
    if (!home && (!you || you.dead)) continue;
    // Back from a death or a bust (a new ped, likely across town): it sets off for you afresh,
    // whatever the fight left it doing, and how near it's come counts from here.
    if (!home && o.pid !== pl.pid) { o.pid = pl.pid; o.fresh = true; o.best = Infinity; o.stuck = 0; }
    if (robot.down > 0) continue;
    const at = home ?? pos!, d = dist(at.x, at.y, robot.body.x, robot.body.y);
    const inCar = !home && you?.vehicle;
    if (home && d < HAND) {
      const b = robot.body;
      if (o.arrived === undefined) {
        if (!clearApproach(w, home)) { refundHome(w, pl, o, 'Entrance blocked.'); continue; }
        o.arrived = w.time;
        textTo(pl, shop.app, `Outside ${home.label}. Meet me on foot within ${HOME_HANDOFF_SECONDS}s.`);
        tellApp(pl, robot.npcName ?? 'a robot', home.label, true);
      }
      if (robot.ai?.task !== 'stand' || robot.ai.post?.x !== home.x || robot.ai.post?.y !== home.y) {
        interruptCommute(robot); delete robot.commute;
        robot.ai!.post = { x: home.x, y: home.y, angle: b.angle, doing: 'Waiting for pickup', straight: true };
        setTask(robot, 'stand');
      }
      if (!you || you.dead || you.vehicle || !pos || dist(pos.x, pos.y, home.x, home.y) >= HAND ||
          dist(pos.x, pos.y, b.x, b.y) >= HAND || roomAt(w, pos.x, pos.y) ||
          w.statics.raycast(b.x, b.y, pos.x, pos.y, 0.6)) continue;
      if (!clearApproach(w, home)) { refundHome(w, pl, o, 'Entrance blocked.'); continue; }
    }
    if (d < HAND && !inCar) {
      if (handOver(w, pl, robot, o)) { close(w, pl, undefined); continue; }
      // You don't have room for it: it says so once, keeps it and stays with you till it fits.
      if (o.full === undefined) {
        o.full = w.time;
        textTo(pl, shop.app, shop.makeRoom.replace('{robot}', robot.npcName ?? 'your robot').replace('{item}', nameOf(o.item)));
      }
    }
    if (home && d < HAND) continue;
    if (!home && o.full !== undefined) {
      if (w.time - o.full >= FULL_WAIT) {
        pl.bank += o.price;
        textTo(pl, shop.app, shop.full.replace('{item}', nameOf(o.item)));
        close(w, pl, robot);
        continue;
      }
      // (Waiting on you to make room has its own limit.)
      o.best = d; o.stuck = 0;
      // It keeps beside you, straight after you if you step off, so it's there once you've room.
      if (d < KEEP_BY) {
        if (robot.ai?.task !== 'stand') { interruptCommute(robot); delete robot.commute; setTask(robot, 'stand'); }
        robot.ai!.post = { x: at.x, y: at.y, angle: robot.body.angle, doing: 'Waiting for you to make room' };
        delete o.to;
        continue;
      }
    }
    // In a vehicle it can't hand over: once it's caught up it asks you out, and after long enough
    // in one it gives up and you're refunded.
    if (inCar) {
      o.car ??= w.time;
      if (!o.asked && d < ASK) { o.asked = true; textTo(pl, shop.app, shop.stepOut.replace('{robot}', robot.npcName ?? 'your robot')); }
      if (w.time - o.car >= CAR_WAIT) {
        pl.bank += o.price;
        textTo(pl, shop.app, shop.waited.replace('{item}', nameOf(o.item)));
        close(w, pl, robot);
        continue;
      }
      // (The wait in a vehicle has its own limit: getting nearer counts from when you're out.)
      o.best = d; o.stuck = 0;
    } else delete o.car;
    const busy = robot.ai?.task === 'flee' || robot.ai?.task === 'chat' || robot.ai?.task === 'attack';
    if (d < o.best - PROGRESS) { o.best = d; o.stuck = 0; }
    else if (!busy && !inCar) o.stuck += dt;
    // Standing still while it's free to come for you (something across its way it can't find a
    // way round on the sidewalk): it goes round, out to the side and on, and picks up its route again
    // from there.
    const post = robot.ai?.post;
    const walking = o.aside !== undefined && w.time < o.aside && robot.ai?.task === 'stand' && !!post;
    if (walking && o.then && dist(post.x, post.y, robot.body.x, robot.body.y) <= 1) { walkTo(robot, o.then); delete o.then; o.aside = w.time + ASIDE; }
    const aside = walking && dist(robot.ai!.post!.x, robot.ai!.post!.y, robot.body.x, robot.body.y) > 1;
    if (!aside) { delete o.aside; delete o.then; }
    if (!busy && !aside && !inCar && d >= HAND) {
      if (!o.spot || dist(o.spot.x, o.spot.y, robot.body.x, robot.body.y) > STILL) { o.spot = { x: robot.body.x, y: robot.body.y }; o.idle = 0; }
      else if ((o.idle += dt) >= STALL && !o.fresh) {
        o.idle = 0;
        const steps = footSteps(robot), way = wayRound(w, robot, ++o.sides, steps);
        if (way) {
          walkTo(robot, way.first);
          o.then = way.then; o.aside = w.time + ASIDE; o.at = w.time; o.round = { x: robot.body.x, y: robot.body.y };
          o.ahead = steps;
          continue;
        }
      }
    }
    const youMoved = !o.to || dist(o.to.x, o.to.y, at.x, at.y) > MOVED;
    const due = (youMoved || robot.ai?.task !== 'wander' || !robot.commute) && w.time - o.at >= REPLAN;
    // Round what blocked it, it goes on along the route it was on (a new course from here could lead
    // straight back the way it came), unless you've moved since.
    const resume = !!o.ahead?.length && !!robot.commute && !busy && !aside && !youMoved && !o.fresh;
    if (resume || o.fresh || (!busy && !aside && due)) {
      // Somewhere new to get to: how near it's come counts from here.
      // (Its way on from round what blocked it may lead off before it comes back: the same, the first
      // few times, once it's got away from where it stood.)
      const round = !!o.round && o.sides <= 3 && dist(o.round.x, o.round.y, robot.body.x, robot.body.y) > 2 * STILL;
      if (youMoved || round) { o.best = d; o.stuck = 0; }
      delete o.round;
      delete o.fresh;
      o.at = w.time;
      if (resume) pickUp(robot, o.ahead!);
      else { o.to = { x: at.x, y: at.y }; steer(w, robot, o.to, home?.lot); }
      delete o.ahead;
    }
  }
}

/** It reaches you: the order goes into your pockets, bought. False, and it keeps it, if it won't fit
 *  (never dropped: a paid order isn't to be lost). */
function handOver(w: World, pl: Player, robot: Ped, o: Order): boolean {
  if (!stowItem(carried(pl.gear), itemIndex(o.item), 1, { bought: true, gear: pl.gear })) return false;
  w.onGear(pl);
  roverSays(w, robot, 'drop', pl);
  endErrand(w, robot);
  return true;
}
