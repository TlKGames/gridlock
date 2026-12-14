// Three-car rear-end chain: exact server contacts and the immediate client
// presentation while snapshots of the second impact are still in flight.
import assert from 'node:assert/strict';
import { VEHICLES, vehicleIndex, RULES } from '../src/shared/packs';
import { newBody, PED_RADIUS, type Body } from '../src/shared/sim/physics';
import { freshParts } from '../src/shared/sim/parts';
import { bumperContact, bump, bumpMasses, crashImpulseShare, movingVehicleContact, obbVsObb, rollingContact, separateContact, vehicleContact } from '../src/shared/sim/dynamic';
import { sweptAgainstMovingVehicle, sweptVehicleContact } from '../src/shared/sim/sweptContact';
import { SpatialHash } from '../src/server/game/spatial';
import { boundedCorrection, CONTACT_STEP_MAX, CONTACT_TICK_MAX, resolveContacts } from '../src/server/game/systems/contacts';
import { updateTrailers } from '../src/server/game/systems/trailers';
import { trailerCentre } from '../src/shared/sim/physics';
import type { Vehicle, Ped } from '../src/server/game/entities';
import type { World } from '../src/server/game/world';
import { CHAIN_PREVIEW_MAX, previewPush, propagateVehicleKicks } from '../src/client/game/obstacles';
import { impactTravel } from '../src/client/game/predict';
import type { EntityStore, ViewEntity } from '../src/client/net/entities';
import type { StaticWorld } from '../src/shared/world/collision';
import { EK } from '../src/shared/protocol';
import { defaultSettings } from '../src/shared/roomSettings';

const type = vehicleIndex('sedan'), spec = VEHICLES[type], L = spec.length;
const shape = (v: { body: Body }) => ({
  x: v.body.x, y: v.body.y, angle: v.body.angle,
  hl: L / 2, hw: spec.width / 2,
});
const depth = (a: { body: Body }, b: { body: Body }) => obbVsObb(shape(a), shape(b))?.depth ?? 0;
const vehicle = (id: number, x: number, y = 1000): Vehicle => ({
  id, spec, body: newBody(x, y, 0), seats: [], mods: undefined,
  hp: spec.hp, dents: [0, 0, 0, 0], burning: -1, parts: freshParts(),
  towedBy: undefined, liftedEnd: undefined, wheelLoad: undefined,
} as unknown as Vehicle);
function fakeWorld(...vehicles: Vehicle[]): World {
  const vehHash = new SpatialHash<Vehicle>();
  const pedHash = new SpatialHash<Ped>();
  for (const v of vehicles) vehHash.insert(v, v.body.x, v.body.y);
  return {
    vehicles: new Map(vehicles.map(v => [v.id, v])),
    peds: new Map(),
    vehHash, pedHash, time: 1, settings: defaultSettings(),
    vehicleStarts: new WeakMap<Vehicle, { x: number; y: number; angle: number; alt: number; time: number }>(),
    statics: { groundAt: () => 0 },
    map: { isWater: () => false },
    emit: () => {},
  } as unknown as World;
}

// Optional isolated solver comparison. Use the same script on each revision.
// Rebuild the initial index outside the timer. Each sample starts with the
// same five-car pileup and 395 distant parked cars.
if (process.argv.includes('--bench-pileup')) {
  const cars = Array.from({ length: 400 }, (_, i) => i < 5
    ? vehicle(i + 1, 1000 + i * (L - .55))
    : vehicle(i + 1, 20 + (i % 20) * 20, 20 + Math.floor(i / 20) * 20));
  const w = fakeWorld(...cars);
  const clear = w.vehHash.clear.bind(w.vehHash);
  let rebuilds = 0;
  w.vehHash.clear = () => { rebuilds++; clear(); };
  const samples: number[] = [];
  for (let i = -100; i < 500; i++) {
    w.time += 1 / 30;
    clear();
    for (let j = 0; j < 5; j++) cars[j].body = newBody(1000 + j * (L - .55), 1000, 0);
    for (const v of cars) w.vehHash.insert(v, v.body.x, v.body.y);
    rebuilds = 0;
    const start = performance.now();
    resolveContacts(w);
    const duration = performance.now() - start;
    if (i >= 0) samples.push(duration);
    for (let j = 1; j < 5; j++) assert.ok(depth(cars[j-1], cars[j]) < .035);
  }
  samples.sort((a,b) => a-b);
  console.log({ rebuilds, medianMs: samples[249], p99Ms: samples[494], positions: cars.slice(0,5).map(v => v.body.x) });
  process.exit(0);
}

// Front vehicle ID 1 is visited before the middle vehicle (ID 2); the first
// impact from the rear car (ID 3) moves the middle into ID 1. A single sorted
// contact pass misses that new ID 1/2 collision until the next tick.
{
  const front = vehicle(1, 1000), middle = vehicle(2, 1000 - L - .02);
  const rear = vehicle(3, middle.body.x - L + .9);
  rear.body.vx = Math.max(.8, Math.min(2, RULES.crashSafe / 2));
  assert.equal(depth(front, middle), 0, 'front and middle initially have a visible gap');
  assert.ok(depth(middle, rear) > .8, 'rear car has just hit the middle');
  const w = fakeWorld(front, middle, rear);
  resolveContacts(w);
  assert.ok(front.body.vx > 0, 'impact impulse reaches the front vehicle in the same tick');
  assert.ok(depth(front, middle) < .015, 'front bumper cannot be penetrated');
  assert.ok(depth(middle, rear) < .015, 'rear bumper cannot be penetrated');
  const before = [front.body.x, middle.body.x, rear.body.x, front.body.vx];
  // A crash pulse can transfer remaining momentum on a second contact
  // pass, but it cannot invent arbitrary velocity or move settled poses.
  resolveContacts(w);
  assert.ok(depth(front, middle) < .015 && depth(middle, rear) < .015);
  assert.ok(Math.abs(front.body.x - before[0]) < .02);
  assert.ok(Math.abs(middle.body.x - before[1]) < .02);
  assert.ok(Math.abs(rear.body.x - before[2]) < .02);
  assert.ok(front.body.vx >= before[3] && front.body.vx <= rear.body.vx + middle.body.vx + before[3] + 2,
    'continued crash compression transfers momentum without runaway acceleration');
}
// In free space no positional relaxation, extra impulses or traffic changes.
{
  const a = vehicle(1, 1000), b = vehicle(2, 1030);
  b.body.vx = 1.5;
  const before = [a.body.x, b.body.x, a.body.vx, b.body.vx];
  resolveContacts(fakeWorld(a, b));
  assert.deepEqual([a.body.x, b.body.x, a.body.vx, b.body.vx], before);
}
// Already-resolved contact uses original mass shares, but never generates a
// second impulse or a second crash event when the chain solver revisits it.
{
  const a = newBody(0, 0), b = newBody(2, 0);
  a.vx = -5; b.vx = 5;
  separateContact(a, spec, b, spec, { nx: -1, ny: 0, depth: .4 });
  assert.equal(a.vx, -5); assert.equal(b.vx, 5);
  assert.ok(Math.abs((a.x - 0) + (b.x - 2)) < 1e-10, 'equal masses split penetration equally');
}
// Client's immediate kick to the middle car must propagate through the next
// bumpers before any authoritative snapshot for the other cars arrives.
{
  const e = (id: number, x: number, alt = 0): ViewEntity => ({
    id, kind: EK.Veh, samples: [], data: [id, EK.Veh, type],
    x, y: 1000, angle: 0, alt, vx: 0, vy: 0, turret: 0,
    trailer: 0, seen: 1,
  } as ViewEntity);
  const front = e(1, 1000), middle = e(2, 1000 - L - .05);
  const far = e(4, 1000 + L + .05), airborne = e(5, 1000 + 2 * L, 20);
  const localCar = e(9, middle.x - L);
  const all = new Map([front, middle, far, airborne, localCar].map(v => [v.id, v]));
  const store = { all } as unknown as EntityStore;
  const statics = { groundAt: () => 0 } as unknown as StaticWorld;
  const kicks = new Map([[2, { dx: 1.3, dy: 0 }]]);
  middle.x += 1.3; // game applies the predictor's immediate visible kick first
  propagateVehicleKicks(store, kicks, localCar.id, statics);
  assert.ok(front.x > 1000.8, 'front car is pushed out of the middle car');
  assert.ok(far.x > 1000 + L + .4, 'third car receives a propagated visual kick');
  assert.equal(airborne.x, 1000 + 2 * L, 'vehicle at another altitude is untouched');
  assert.equal(localCar.x, middle.x - 1.3 - L, 'local predicted car is not repositioned');
  assert.ok((obbVsObb(
    { x: front.x, y: front.y, angle: 0, hl: L / 2, hw: spec.width / 2 },
    { x: middle.x, y: middle.y, angle: 0, hl: L / 2, hw: spec.width / 2 })?.depth ?? 0) < 1e-3);
  const unchanged = [front.x, middle.x, far.x];
  propagateVehicleKicks(store, new Map(), localCar.id, statics);
  assert.deepEqual([front.x, middle.x, far.x], unchanged, 'no kick means no render work');
}

// Reproduce the regression reported after the first chain patch: when bumper
// penetration exceeds the width of the car, generic SAT chooses the SIDE as
// the shortest path out, teleporting the lead car across its lane.
{
  const a = { x: 1000, y: 1000, angle: 0, hl: L / 2, hw: spec.width / 2 };
  const b = { ...a, x: a.x - L + spec.width + .25 };
  const raw = obbVsObb(a, b)!;
  assert.ok(Math.abs(raw.ny) > .99, 'plain SAT reproduces the sideward jump from a deep rear hit');
  const bumper = bumperContact(a, b)!;
  assert.ok(Math.abs(bumper.nx) > .99 && Math.abs(bumper.ny) < 1e-10,
    'collinear cars must separate lengthwise even with deep overlap');
  assert.ok(bumper.depth > spec.width);
  assert.deepEqual(vehicleContact(a, b), bumper, 'server and local prediction share the corrected contact');
  // An actual side impact is still allowed to separate sideways.
  const side = { ...a, x: a.x + .1, y: a.y + spec.width - .15 };
  assert.equal(bumperContact(a, side), null, 'side-swipe must not become a bumper collision');
  assert.deepEqual(vehicleContact(a, side), obbVsObb(a, side));
  // Server pairs sort by ID; local prediction puts our car first. The
  // contact must be independent of that ordering, even on a gentle bend.
  const angled = { ...b, angle: .2, y: b.y + .1 };
  const ab = bumperContact(a, angled)!, ba = bumperContact(angled, a)!;
  assert.ok(ab && ba, 'slightly angled, centered bumpers still share a forward contact');
  assert.ok(Math.abs(ab.nx + ba.nx) < 1e-10 && Math.abs(ab.ny + ba.ny) < 1e-10,
    'swapped pair has opposite normal');
  assert.ok(Math.abs(ab.depth - ba.depth) < 1e-10,
    'swapped pair has identical penetration depth');
  const crossing = { ...a, x: a.x + 1, y: a.y + .1, angle: Math.PI / 2 };
  assert.equal(bumperContact(a, crossing), null, 'crossing traffic keeps the SAT normal');
}
// Even the authoritative solver used to slide the front car sideways if the
// overlap was already deep when its first contact was examined.
{
  const front = vehicle(1, 1000);
  const middle = vehicle(2, 1000 - L + spec.width + .25);
  middle.body.vx = 2;
  assert.ok(Math.abs(obbVsObb(shape(front), shape(middle))!.ny) > .99);
  resolveContacts(fakeWorld(front, middle));
  assert.ok(Math.abs(front.body.y - 1000) < 1e-10, 'server must not eject the lead car sideways');
  assert.ok(Math.abs(middle.body.y - 1000) < 1e-10, 'server must not eject the middle car sideways');
  assert.ok(front.body.x > 1000, 'front car is pushed forward instead');
  assert.ok(depth(front, middle) < .015);
}
// Client visual propagation: the middle car can receive a several-meter kick
// while the front car's server snapshot is delayed. Push forward, not sideways.
{
  const e = (id: number, x: number, y = 1000): ViewEntity => ({
    id, kind: EK.Veh, samples: [], data: [id, EK.Veh, type],
    x, y, angle: 0, alt: 0, vx: 0, vy: 0, turret: 0,
    trailer: 0, seen: 1,
  } as ViewEntity);
  const front = e(1, 1000), middle = e(2, 1000 - L - .05);
  const side = e(3, middle.x + spec.width + 1, 1000 + spec.width - .15);
  const local = e(9, middle.x - L);
  const store = { all: new Map([front, middle, side, local].map(v => [v.id, v])) } as unknown as EntityStore;
  const statics = { groundAt: () => 0 } as unknown as StaticWorld;
  const dx = spec.width + 1.25;
  middle.x += dx;
  side.x = middle.x; // neighbor beside the middle car, not another car ahead
  propagateVehicleKicks(store, new Map([[middle.id, { dx, dy: 0 }]]), local.id, statics);
  assert.ok(front.x > 1000 + spec.width, 'deep impact pushes the front car along the lane');
  assert.equal(front.y, 1000, 'deep overlap must not teleport the front car sideways');
  assert.equal(side.y, 1000 + spec.width - .15, 'side-by-side car is not kicked into another lane');
  assert.equal(local.x, middle.x - dx - L, 'the local predicted car remains untouched');
}
// Don't clear pre-existing interpolation overlap in one frame. Only new
// penetration introduced by the player's immediate kick may propagate.
{
  const e = (id: number, x: number): ViewEntity => ({
    id, kind: EK.Veh, samples: [], data: [id, EK.Veh, type], x, y: 1000, angle: 0,
    alt: 0, vx: 0, vy: 0, turret: 0, trailer: 0, seen: 1,
  } as ViewEntity);
  const front = e(1, 1000), middle = e(2, 1000 - L + .8), me = e(3, middle.x - L);
  const prior = front.x;
  const kick = .5;
  middle.x += kick;
  const store = { all: new Map([front, middle, me].map(v => [v.id, v])) } as unknown as EntityStore;
  propagateVehicleKicks(store, new Map([[middle.id, { dx: kick, dy: 0 }]]), me.id,
    { groundAt: () => 0 } as unknown as StaticWorld);
  assert.ok(Math.abs(front.x - prior - kick) < 1e-8, 'only newly induced overlap is shown immediately');
}

// T-bone chain: a perpendicular vehicle shoves a second car into the side
// of a third, and the pedestrian beyond the third must be resolved AFTER
// the chain (not against the third car's pre-impact position).
{
  const front = vehicle(1, 1000);
  const middle = vehicle(2, 1000, 1000 + spec.width + .05);
  const striker = vehicle(3, 1000, middle.body.y + spec.width + .15);
  striker.body.angle = Math.PI / 2;
  striker.body.vy = -2;
  const pedestrian = {
    id: 10, spec: {}, body: newBody(1000, 1000 - spec.width / 2 - PED_RADIUS - .1),
    seats: [], jumpT: 0, down: 0, dead: false,
  } as unknown as Ped;
  const footY = pedestrian.body.y;
  const w = fakeWorld(front, middle, striker);
  w.peds.set(pedestrian.id, pedestrian);
  w.pedHash.insert(pedestrian, pedestrian.body.x, pedestrian.body.y);
  assert.equal(depth(front, middle), 0, 'side neighbors begin separated');
  resolveContacts(w);
  assert.ok(front.body.y < 999.99, 'side chain reaches the outer vehicle');
  assert.ok(depth(front, middle) < .015, 'side collision chain is separated in this tick');
  assert.ok(pedestrian.body.y < footY, 'walker beyond the displaced vehicle is cleared in the same tick');
}
// Immediate side kick must carry through to neighboring vehicle visuals,
// without granting a spontaneous kick to a pre-existing contact.
{
  const e = (id: number, y: number, angle = 0): ViewEntity => ({
    id, kind: EK.Veh, samples: [], data: [id, EK.Veh, type],
    x: 1000, y, angle, alt: 0, vx: 0, vy: 0, turret: 0,
    trailer: 0, seen: 1,
  } as ViewEntity);
  const front = e(1, 1000), middle = e(2, 1000 + spec.width + .05);
  const striker = e(3, middle.y + spec.width + .15, Math.PI / 2);
  const walker = { ...e(10, 1000 - spec.width / 2 - PED_RADIUS - .1), kind: EK.Ped };
  const priorFootY = walker.y;
  const priorFrontY = front.y;
  const dy = -.8;
  striker.y += dy;
  const store = { all: new Map([front, middle, striker, walker].map(v => [v.id, v])) } as unknown as EntityStore;
  propagateVehicleKicks(store, new Map([[striker.id, { dx: 0, dy }]]), 99,
    { groundAt: () => 0 } as unknown as StaticWorld);
  assert.ok(middle.y < 1000 + spec.width - .1, 'side hit moves its immediate neighbor');
  assert.ok(front.y < priorFrontY - .01, 'side hit propagates beyond the next car');
  assert.equal(front.x, 1000, 'side impact does not invent an x-axis jump');
  assert.ok(walker.y < priorFootY, 'walker visually gives way to freshly displaced car');
}
// Glancing/diagonal collisions must use the real OBB normal rather than a
// bumper-only shortcut, and the induced penetration must be nonnegative.
{
  const a = { x: 1000, y: 1000, angle: .35, hl: L / 2, hw: spec.width / 2 };
  const b = { x: 1000 + spec.width * .65, y: 1000 + spec.width * .7,
    angle: -.5, hl: L / 2, hw: spec.width / 2 };
  const hit = vehicleContact(a, b);
  assert.ok(hit && hit.depth > 0, 'diagonal intersection produces a contact');
  const reverse = vehicleContact(b, a)!;
  assert.ok(Math.abs(hit.nx + reverse.nx) < 1e-8 &&
    Math.abs(hit.ny + reverse.ny) < 1e-8, 'diagonal contacts reverse their normal when order flips');
}

// Dimensional mass: a longer/wider body carries more collision inertia
// even when the baseline nominal mass is identical.
{
  const compact = { mass: 1500, length: 3.5, width: 1.6, movement: 'wheels' };
  const heavyBody = { mass: 1500, length: 7, width: 2.5, movement: 'wheels' };
  assert.ok(bumpMasses(heavyBody, compact)[0] > bumpMasses(heavyBody, compact)[1],
    'larger footprint has greater effective mass at the same nominal weight');
  const hit = { nx: 1, ny: 0, depth: .2 };
  const large = newBody(0, 0), small = newBody(0, 0);
  const strikerA = newBody(-3, 0), strikerB = newBody(-3, 0);
  strikerA.vx = strikerB.vx = 10;
  bump(large, heavyBody, strikerA, compact, hit);
  bump(small, compact, strikerB, compact, hit);
  assert.ok(large.vx < small.vx, 'larger car gets less velocity from an identical collision');
}
// Centered bumper impact stays straight, but hitting the same end near a
// corner produces yaw and the struck car starts rotating immediately.
{
  const h = { nx: 1, ny: 0, depth: .2 };
  const centered = newBody(0, 0), centeredStriker = newBody(-L, 0);
  centeredStriker.vx = 9;
  bump(centered, spec, centeredStriker, spec, h);
  const corner = newBody(0, 0), cornerStriker = newBody(-L, spec.width * .3);
  cornerStriker.vx = 9;
  bump(corner, spec, cornerStriker, spec, h);
  assert.ok(Math.abs(centered.av) < 1e-8, 'centered rear impact has no invented torque');
  assert.ok(Math.abs(corner.av) > .01, 'rear quarter strike imparts angular velocity');
}
// Even when a visual side kick is longer than the width of the hit car,
// follow the FIRST contact along the swept path, not the opposite face at
// the final (already crossed) position.
{
  const e = (id: number, y: number): ViewEntity => ({
    id, kind: EK.Veh, samples: [], data: [id, EK.Veh, type],
    x: 1000, y, angle: 0, alt: 0, vx: 0, vy: 0, turret: 0, trailer: 0, seen: 1,
  } as ViewEntity);
  const third = e(1, 1000), middle = e(2, 1000 + spec.width + .05);
  const side = e(3, middle.y + spec.width + .05);
  const before = [third.y, middle.y];
  const dy = -spec.width * 2.1;
  side.y += dy;
  const store = { all: new Map([third, middle, side].map(v => [v.id, v])) } as unknown as EntityStore;
  propagateVehicleKicks(store, new Map([[side.id, { dx: 0, dy }]]), 99,
    { groundAt: () => 0 } as unknown as StaticWorld);
  assert.ok(middle.y < before[1] - .1, 'intermediate vehicle takes the sideways hit');
  assert.ok(third.y < before[0] - .01, 'middle vehicle cannot pass through third without moving it');
}

// Regression: a side hit must travel through an entire row of vehicles, not
// merely animate the first struck vehicle. Check penetration between EVERY
// pair, since checking only that the third car moved missed the earlier bug.
{
  const e = (id: number, y: number): ViewEntity => ({
    id, kind: EK.Veh, samples: [], data: [id, EK.Veh, type],
    x: 1000, y, angle: 0, alt: 0, vx: 0, vy: 0, turret: 0, trailer: 0, seen: 1,
  } as ViewEntity);
  const spacing = spec.width + .04;
  const cars = Array.from({ length: 5 }, (_, i) => e(i + 1, 1000 + i * spacing));
  const original = cars.map(v => v.y);
  const kicker = cars[4], dy = -2.8;
  kicker.y += dy;
  const store = { all: new Map(cars.map(v => [v.id, v])) } as unknown as EntityStore;
  propagateVehicleKicks(store, new Map([[kicker.id, { dx: 0, dy }]]), 99,
    { groundAt: () => 0 } as unknown as StaticWorld);
  for (let i = 0; i < 4; i++) {
    assert.ok(cars[i].y < original[i] - .1, `side impact reaches vehicle ${i + 1}`);
    const a = { x: cars[i].x, y: cars[i].y, angle: 0, hl: L / 2, hw: spec.width / 2 };
    const b = { x: cars[i + 1].x, y: cars[i + 1].y, angle: 0, hl: L / 2, hw: spec.width / 2 };
    assert.ok((obbVsObb(a, b)?.depth ?? 0) < .03,
      `vehicles ${i + 1} and ${i + 2} must not pass through one another`);
  }
}
// The server also needs to settle all members of a multi-vehicle row in the
// same tick, including the last pair beyond the initial direct collision.
{
  const spacing = spec.width + .04;
  const cars = Array.from({ length: 5 }, (_, i) => vehicle(i + 1, 1000, 1000 + i * spacing));
  cars[4].body.y -= 1.3;
  cars[4].body.vy = -5;
  resolveContacts(fakeWorld(...cars));
  for (let i = 0; i < cars.length - 1; i++) {
    assert.ok(depth(cars[i], cars[i + 1]) < .03,
      `server side-chain pair ${i + 1}/${i + 2} remains separated`);
  }
}

// Continuous SAT: two cars that are separated at BOTH ends of a fast
// movement still touch somewhere along the path. Without this check the
// regular endpoint SAT reports no collision at all.
{
  const b = { x: 1000, y: 1000, angle: 0, hl: L / 2, hw: spec.width / 2 };
  const a = { ...b, x: 1000 + L + .7 };
  const startX = 1000 - L - .7;
  assert.equal(vehicleContact(a, b), null, 'endpoints are separated');
  assert.equal(vehicleContact({ ...a, x: startX }, b), null, 'starting pose is separated');
  const hit = sweptVehicleContact(a, startX, a.y, b, b.x, b.y);
  assert.ok(hit && hit.t > 0 && hit.t < 1, 'sweep finds the skipped collision');
  assert.ok(hit.nx < -.99 && Math.abs(hit.ny) < .01, 'contact enters on the near bumper');
  assert.equal(sweptVehicleContact({ ...a, y: 1020 }, startX, 1020, b, b.x, b.y),
    null, 'a parallel pass in another lane stays collision-free');
}
// Server integration: high-speed step crossing a parked car must not exit
// on its far side. We intentionally create a movement longer than a vehicle
// (for example a lagged physics step) to test the tunneling failure.
{
  const parked = vehicle(1, 1000);
  const incoming = vehicle(2, 1000 + L + .7);
  const from = 1000 - L - .7;
  incoming.body.vx = 30;
  const w = fakeWorld(parked, incoming);
  w.vehicleStarts.set(parked, { x: parked.body.x, y: parked.body.y, angle: 0, alt: 0, time: w.time });
  w.vehicleStarts.set(incoming, { x: from, y: incoming.body.y, angle: 0, alt: 0, time: w.time });
  resolveContacts(w);
  assert.ok(incoming.body.x < parked.body.x, 'fast car stops at its FIRST contact rather than crossing');
  assert.ok(parked.body.vx > 0, 'swept impact transfers an impulse to the target');
  assert.ok(depth(parked, incoming) < .03, 'rewound contact does not leave an overlap');
}
// Deep overlap at the end of a step: plain static SAT picks the side as
// the shortest exit, but the first swept bumper must hold the incoming car
// on its original side and transfer momentum lengthwise.
{
  const parked = vehicle(1, 1000);
  const incoming = vehicle(2, 1000 + L / 2);
  const from = 1000 - L - .5;
  incoming.body.vx = 22;
  assert.ok(Math.abs(obbVsObb(shape(incoming), shape(parked))!.ny) > .9,
    'deep final overlap would choose a sideways SAT normal');
  const w = fakeWorld(parked, incoming);
  w.vehicleStarts.set(parked, { x: parked.body.x, y: parked.body.y, angle: 0, alt: 0, time: w.time });
  w.vehicleStarts.set(incoming, { x: from, y: incoming.body.y, angle: 0, alt: 0, time: w.time });
  resolveContacts(w);
  assert.ok(incoming.body.x < parked.body.x, 'first bumper is retained instead of flipping sides');
  assert.ok(Math.abs(incoming.body.y - parked.body.y) < 1e-5, 'deep impact stays in lane');
  assert.ok(parked.body.vx > 0, 'bumper impulse reaches parked vehicle');
}
// Five-car visual side row with one vehicle crossing two complete widths;
// every pair must remain separated, even beyond the first struck vehicle.
{
  const e = (id: number, y: number): ViewEntity => ({
    id, kind: EK.Veh, samples: [], data: [id, EK.Veh, type],
    x: 1000, y, angle: 0, alt: 0, vx: 0, vy: 0, turret: 0, trailer: 0, seen: 1,
  } as ViewEntity);
  const spacing = spec.width + .03;
  const cars = Array.from({ length: 5 }, (_, i) => e(i + 1, 1000 + i * spacing));
  const source = cars[4], prior = source.y, kick = -spec.width * 2.5;
  source.y += kick;
  const store = { all: new Map(cars.map(v => [v.id, v])) } as unknown as EntityStore;
  propagateVehicleKicks(store, new Map([[source.id, { dx: 0, dy: kick }]]), 99,
    { groundAt: () => 0 } as unknown as StaticWorld);
  for (let i = 0; i < cars.length - 1; i++) {
    const left = { x: cars[i].x, y: cars[i].y, angle: 0, hl: L / 2, hw: spec.width / 2 };
    const right = { x: cars[i+1].x, y: cars[i+1].y, angle: 0, hl: L / 2, hw: spec.width / 2 };
    assert.ok((obbVsObb(left, right)?.depth ?? 0) < .03,
      `every secondary pair must separate: ${i+1}/${i+2}`);
  }
  assert.ok(cars[0].y < 1000, 'impact propagates all the way through the row');
  assert.ok(source.y < prior, 'source truly crosses the original near-side position');
}
// The first struck car has already gained velocity from the local player's
// impact, but it has not yet visibly penetrated the next one. The whole
// closely spaced row must begin reacting before server snapshots arrive.
{
  const e = (id: number, y: number): ViewEntity => ({
    id, kind: EK.Veh, samples: [], data: [id, EK.Veh, type],
    x: 1000, y, angle: 0, alt: 0, vx: 0, vy: 0,
    turret: 0, trailer: 0, seen: 1,
  } as ViewEntity);
  const gap = .025;
  const cars = Array.from({ length: 4 }, (_, i) => e(i + 1, 1000 + i * (spec.width + gap)));
  const before = cars.map(c => c.y);
  const store = { all: new Map(cars.map(v => [v.id, v])) } as unknown as EntityStore;
  propagateVehicleKicks(store,
    new Map([[cars[3].id, { dx: 0, dy: 0, vx: 0, vy: -12 }]]), 99,
    { groundAt: () => 0 } as unknown as StaticWorld);
  assert.ok(cars[2].y < before[2] - .01, 'first downstream car starts reacting to momentum');
  assert.ok(cars[1].y < before[1] - .01, 'second downstream car reacts in same frame');
  assert.ok(cars[0].y < before[0] - .005, 'third downstream car reacts without a network roundtrip');
  for (let i = 0; i < 3; i++) {
    const a = { x: cars[i].x, y: cars[i].y, angle: 0, hl: L / 2, hw: spec.width / 2 };
    const b = { x: cars[i+1].x, y: cars[i+1].y, angle: 0, hl: L / 2, hw: spec.width / 2 };
    assert.ok((obbVsObb(a,b)?.depth ?? 0) < .03, 'immediate response cannot leave new visual overlap');
  }
}
// A predicted impulse is not a general traffic movement: outside its short
// collision horizon it must not move a vehicle or propagate to pedestrians.
{
  const e = (id: number, y: number): ViewEntity => ({
    id, kind: EK.Veh, samples: [], data: [id, EK.Veh, type],
    x: 1000, y, angle: 0, alt: 0, vx: 0, vy: 0,
    turret: 0, trailer: 0, seen: 1,
  } as ViewEntity);
  const near = e(1, 1000), far = e(2, 1000 + spec.width + 2), mover = e(3, 1000 + 2 * (spec.width + 2));
  const store = { all: new Map([near,far,mover].map(v => [v.id,v])) } as unknown as EntityStore;
  propagateVehicleKicks(store,
    new Map([[mover.id, { dx: 0, dy: 0, vx: 0, vy: -7 }]]), 99,
    { groundAt: () => 0 } as unknown as StaticWorld);
  assert.equal(far.y, 1000 + spec.width + 2, 'car beyond lookahead must remain still');
  assert.equal(near.y, 1000, 'unrelated vehicle is unaffected');
}

// Visual impact distance is an integral of momentum, not a magic
// teleport-distance clamp. It begins at zero, is continuous in elapsed
// time, grows with true impact speed, then yields to server snapshots.
{
  const lag = .25;
  assert.equal(impactTravel(0, lag), 0, 'first impact frame has no position jump');
  const first = impactTravel(.016, lag), later = impactTravel(.035, lag);
  assert.ok(first > 0 && first < .016 && later > first,
    'predicted contact follows velocity continuously through early frames');
  assert.ok(Math.abs(impactTravel(.016, lag, .6) * 20) <= 20 * .016,
    'visual distance cannot exceed speed multiplied by elapsed time');
  assert.ok(impactTravel(.3, lag) < impactTravel(.25, lag),
    'prediction transfers motion to authoritative snapshot on handoff');
  assert.ok(impactTravel(1, lag) < impactTravel(.3, lag),
    'old momentum preview decays without snapping');
}
// Bike and tracked collisions must use the same mass-weighted contact-point
// impulse as cars, not the generic response that previously ignored rig locks.
{
  const bike = VEHICLES[vehicleIndex('streetbike')];
  const car = VEHICLES[vehicleIndex('sedan')];
  const tank = VEHICLES[vehicleIndex('tank')];
  assert.ok(rollingContact(bike, car), 'motorcycle versus car uses grounded impulse');
  assert.ok(rollingContact(bike, bike), 'two motorcycles share the same impulse path');
  assert.ok(rollingContact(tank, bike), 'tracked vehicle versus motorcycle uses grounded impulse');
  assert.equal(rollingContact({ ...car, movement: 'boat' }, bike), false,
    'boats cannot accidentally use the ground-vehicle response');
  const target = newBody(0, 0), striker = newBody(-3, .25);
  striker.vx = 11;
  const impact = bump(target, car, striker, bike, { nx: 1, ny: 0, depth: .15 });
  assert.ok(impact > 0 && target.vx > 0 && striker.vx < 11, 'bike delivers impulse to a car');
  assert.ok(target.av !== 0, 'off-center bike strike rotates a car');
  const fixed = newBody(0, 0), rider = newBody(-3, 0);
  rider.vx = 9;
  bump(fixed, { ...car, movement: 'legs' }, rider, bike,
    { nx: 1, ny: 0, depth: .1 }, false, true, false);
  assert.equal(fixed.vx, 0, 'general impulse does not accelerate a locked rig');
}
// Articulated trailer contacts must detect a corner of an entire car and
// transfer momentum by mass rather than the old three circle probes.
{
  const semi = VEHICLES[vehicleIndex('semi')];
  const tractor = {
    ...vehicle(30, 1000), spec: semi, hp: semi.hp,
    trailer: 0, plannedTrailer: 0, body: newBody(1000, 1000, 0),
  } as Vehicle;
  const ctr = trailerCentre(tractor.body, semi, 0);
  const car = vehicle(31, ctr.x, ctr.y + (semi.trailer!.width + spec.width) / 2 - .25);
  tractor.body.vy = 7;
  const before = car.body.y;
  updateTrailers(fakeWorld(tractor, car), 1 / 30);
  assert.ok(car.body.y > before, 'trailer pushes an overlapping car out of its footprint');
  assert.ok(car.body.vy > 0, 'trailer transfers momentum to the struck car');
}
console.log('Vehicle classes: motorcycle, tracked, locked contacts and trailer OBB impact passed.');
// The visual follow-on prediction must not teleport a car several meters just
// because the initial collision predicts a large speed. Actual contact
// separation still uses the existing accurate geometry path.
{
  assert.equal(previewPush(0), 0, 'stationary preview stays stationary');
  assert.equal(previewPush(-1), 0, 'negative prediction never pushes backwards');
  assert.equal(previewPush(.1), .1, 'gentle chain contacts keep their small movement');
  assert.equal(previewPush(5), CHAIN_PREVIEW_MAX,
    'high speed preview is limited to a small visual displacement');
  assert.ok(CHAIN_PREVIEW_MAX < .3, 'no one-frame multi-meter forecast');
}
// A high-speed path into a wide car must retain the first incoming face,
// not use a perpendicular shallowest-axis ejection at the endpoint.
{
  const car = { x: 1000, y: 1000, angle: 0, hl: L/2, hw: spec.width/2 };
  const incoming = { ...car, x: 1000 + L*.45 };
  const first = sweptVehicleContact(incoming, 1000 - L - .3, 1000, car, car.x, car.y);
  assert.ok(first && first.nx < -.99, 'swept contact preserves incoming bumper normal');
  const t = Math.max(0, first!.t - .0001);
  const at = { ...incoming, x: 1000 - L - .3 + (incoming.x - (1000 - L - .3)) * t };
  assert.equal(vehicleContact(at, car), null, 'pre-contact rewind does not leave a deep overlap');
}
console.log('Vehicle collisions: bounded high-speed preview and first-face contact passed.');

// Two moving cars may cross completely while both end frames look clear.
// Treating the target as stationary at its endpoint can falsely classify the
// starting pair as overlapping and miss the impact entirely.
{
  const dt = 1 / 30;
  const a = { x: 9, y: 1000, angle: 0, hl: L / 2, hw: spec.width / 2 };
  const b = { x: -9, y: 1000, angle: 0, hl: L / 2, hw: spec.width / 2,
    vx: -18 / dt, vy: 0 };
  assert.equal(vehicleContact(a, b), null, 'two crossing cars end separated');
  assert.equal(vehicleContact({ ...a, x: -9 }, { ...b, x: 9 }), null,
    'two crossing cars start separated');
  assert.equal(sweptVehicleContact(a, -9, 1000, b, b.x, b.y), null,
    'incorrect stationary-target sweep misses a crossing car');
  const impact = sweptAgainstMovingVehicle(a, -9, 1000, b, dt);
  assert.ok(impact && impact.t > 0 && impact.t < 1 && impact.nx < 0,
    'relative-motion sweep detects a passing oncoming vehicle');
  const same = { x: 9, y: 1020, angle: 0, hl: L / 2, hw: spec.width / 2,
    vx: 18 / dt, vy: 0 };
  assert.equal(sweptAgainstMovingVehicle(a, -9, 1000, same, dt), null,
    'parallel cars in another lane do not create false side impacts');
}
// Geometry alone can mistake a sideways, deep near-parallel collision for a
// nose-to-tail bumper contact. The real closing velocity decides which face
// is physically being hit; actual rear impacts keep the bumper response.
{
  const b = { x: 0, y: 0, angle: 0, hl: L / 2, hw: spec.width / 2 };
  const a = { ...b, x: .6, y: .2 };
  const staticHit = vehicleContact(a, b)!;
  assert.ok(staticHit.nx > .99 && Math.abs(staticHit.ny) < .01,
    'static bumper preference initially selects the long axis');
  const side = movingVehicleContact(a, b, 0, -8, 0, 0)!;
  assert.ok(side.ny > .99 && Math.abs(side.nx) < .01,
    'lateral closing direction uses the side face instead of a lengthwise teleport');
  const rear = movingVehicleContact(a, b, -8, 0, 0, 0)!;
  assert.ok(rear.nx > .99 && Math.abs(rear.ny) < .01,
    'genuine longitudinal closing retains bumper contact');
  const parked = movingVehicleContact(a, b, 0, 0, 0, 0)!;
  assert.ok(parked.nx > .99, 'stationary piles have stable existing contact normals');
  const reverse = movingVehicleContact(b, a, 0, 0, 0, -8)!;
  assert.ok(reverse.ny < -.99, 'reversing pair order reverses the side normal');
}
console.log('Vehicle collisions: relative-motion sweeps and velocity-aware side impacts passed.');

// Deep static pileups must relax by bounded corrections, not teleport an
// intermediate car several meters when two neighbors press on it together.
{
  const deep = boundedCorrection(10, -10);
  assert.ok(Math.abs(Math.hypot(deep.dx, deep.dy) - CONTACT_STEP_MAX) < 1e-10,
    'deep corrections are bounded per wave');
  assert.deepEqual(boundedCorrection(.1, -.2), { dx: .1, dy: -.2 },
    'shallow contact corrections remain exact');
  assert.deepEqual(boundedCorrection(0, 0), { dx: 0, dy: 0 },
    'resting contacts do not create drift');
}
// Island settlement must not depend on vehicle storage/hash insertion order.
// Each car is overlapping both its neighbors; processing those independently
// used to shift a middle car, then resolve against the already-shifted pose.
{
  const run = (order: number[]) => {
    const cars = Array.from({ length: 5 }, (_, i) =>
      vehicle(i + 1, 1000 + i * (L - .55)));
    const w = fakeWorld(...order.map(i => cars[i]));
    resolveContacts(w);
    const poses = cars.map(c => c.body.x);
    for (let i = 0; i < cars.length - 1; i++)
      assert.ok(depth(cars[i], cars[i + 1]) < .035,
        'active five-car island fully separates by the end of the tick');
    return poses;
  };
  const forward = run([0,1,2,3,4]);
  const reverse = run([4,3,2,1,0]);
  for (let i = 0; i < forward.length; i++)
    assert.ok(Math.abs(forward[i] - reverse[i]) < .005,
      `collision island placement does not depend on insertion order at car ${i + 1}`);
}

// Simultaneous impulses also need deterministic ordering, not merely the
// final positional correction. Two cars meet one middle vehicle at once.
{
  const run = (order: number[]) => {
    const cars = [vehicle(1, 1000 - L + .4),
      vehicle(2, 1000), vehicle(3, 1000 + L - .4)];
    cars[0].body.vx = 7;
    cars[2].body.vx = -5;
    resolveContacts(fakeWorld(...order.map(i => cars[i])));
    return cars.map(c => [c.body.x, c.body.vx]);
  };
  const normal = run([0, 1, 2]);
  const reverse = run([2, 1, 0]);
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs(normal[i][0] - reverse[i][0]) < .005,
      `simultaneous impact position is insertion independent at car ${i + 1}`);
    assert.ok(Math.abs(normal[i][1] - reverse[i][1]) < 1e-8,
      `simultaneous impact impulse is insertion independent at car ${i + 1}`);
  }
}
console.log('Vehicle collisions: bounded contact islands and order-independent five-car pileups passed.');

// Predicted movement is entirely velocity-driven. An enormous overlap
// must not manufacture another positional kick on top of the physical hit.
{
  const lag = .25;
  const early = 16 * impactTravel(.016, lag);
  const later = 16 * impactTravel(.06, lag);
  assert.ok(early > 0 && early < 16 * .016 && later > early,
    'newly struck car moves no farther than its impact velocity allows');
  assert.ok(32 * impactTravel(.06, lag) > later,
    'a more violent collision reacts faster, without distance caps');
  assert.equal(0 * impactTravel(.06, lag), 0,
    'resting overlap cannot produce fake visual motion');
  assert.ok(-16 * impactTravel(.06, lag) < 0,
    'impact direction follows the real velocity');
}
console.log('Vehicle collisions: first contact uses integrated momentum, not pose teleport.');
// The same island can run 32 relaxation waves. All those waves must share a
// single per-tick displacement budget: a deeply overlapping car should be
// nudged over successive ticks, never teleported several meters at once.
{
  const a = vehicle(61, 1000);
  const b = vehicle(62, 1000 + .65);
  const w = fakeWorld(a, b);
  const before = [a.body.x, b.body.x];
  resolveContacts(w);
  assert.ok(Math.abs(a.body.x - before[0]) <= CONTACT_TICK_MAX + 1e-8,
    'first body stays within one tick of contact motion budget');
  assert.ok(Math.abs(b.body.x - before[1]) <= CONTACT_TICK_MAX + 1e-8,
    'second body stays within one tick of contact motion budget');
  assert.ok(depth(a, b) > 0,
    'extreme overlap is not removed by a single teleport');
  for (let tick = 0; tick < 5; tick++) resolveContacts(w);
  assert.ok(depth(a, b) < .03, 'deep overlap clears progressively over subsequent ticks');
}
// The swinging trailer uses its own weight and bounded penetration, not
// a composite tractor-plus-trailer proxy that ejects cars in a single step.
{
  const semi = VEHICLES[vehicleIndex('semi')];
  const rig = { ...vehicle(70, 1000), spec: semi, hp: semi.hp,
    trailer: 0, plannedTrailer: 0, body: newBody(1000, 1000, 0) } as Vehicle;
  const center = trailerCentre(rig.body, semi, 0);
  const car = vehicle(71, center.x, center.y + .15);
  rig.body.vy = 8;
  const initial = [rig.body.y, car.body.y];
  updateTrailers(fakeWorld(rig, car), 1 / 30);
  assert.ok(Math.abs(car.body.y - initial[1]) < .35,
    'deep trailer contact cannot teleport a struck sedan');
  assert.ok(Math.abs(rig.body.y - initial[0]) < .35,
    'deep trailer overlap cannot teleport the tractor');
  assert.ok(car.body.vy > 0,
    'trailer still transfers actual momentum at speed');
}
console.log('Vehicle collisions: per-tick island and semi-trailer impact displacement bounded.');

// No first-contact displacement limit is tied to a vehicle class or its
// size. Shared bump() can transfer velocity without moving either pose.
{
  for (const id of ['sedan', 'streetbike', 'tank', 'semi']) {
    const heft = VEHICLES[vehicleIndex(id)];
    const target = newBody(0, 0), striker = newBody(-heft.length, 0);
    striker.vx = 12;
    const before = [target.x, target.y, striker.x, striker.y];
    const impulse = bump(target, spec, striker, heft,
      { nx: 1, ny: 0, depth: 0 });
    assert.ok(impulse > 0 && target.vx > 0,
      `${id}: first hit transfers physical momentum`);
    assert.deepEqual([target.x, target.y, striker.x, striker.y], before,
      `${id}: first impulse has no speculative positional teleport`);
  }
}
console.log('Vehicle collisions: every vehicle class predicts impulse without position jumps.');

// Crash pulses, not arbitrary teleport limits: momentum transfers from a
// heavy rig to a small car over consecutive contacts. The initial velocity
// change is a fraction of the full rigid-body shock, followed by a gradually
// diminishing transfer rather than a one-tick jump.
{
  const semi = VEHICLES[vehicleIndex('semi')];
  const car = VEHICLES[vehicleIndex('sedan')];
  const initial = newBody(0, 0), truck = newBody(-6, 0);
  truck.vx = 18;
  const h = { nx: 1, ny: 0, depth: 0 };
  const first = bump(initial, car, truck, semi, h);
  const early = initial.vx;
  assert.equal(first, 18, 'impact severity still reflects actual closing speed');
  assert.ok(early > 0 && early < 18 * .65,
    'semi impact initially transfers only part of its speed to the sedan');
  let previous = early;
  for (let tick = 0; tick < 5; tick++) {
    bump(initial, car, truck, semi, h);
    assert.ok(initial.vx >= previous - 1e-8,
      'compressing contact continues transferring forward momentum');
    previous = initial.vx;
  }
  assert.ok(initial.vx > early,
    'impact pulse continues over the following contact steps');
  assert.ok(crashImpulseShare(1 / 60) < crashImpulseShare(1 / 30) &&
    crashImpulseShare(0) === 0,
    'pulse share depends on physical elapsed time, not arbitrary distance');
  assert.ok(crashImpulseShare(1 / 30) < -Math.expm1(-(1 / 30) / .075),
    'the tuned 90ms pulse transfers less momentum on the first tick than the previous 75ms response');
  const boat = { ...car, movement: 'boat' };
  const boatA = newBody(0, 0), boatB = newBody(-6, 0);
  boatB.vx = 18;
  bump(boatA, boat, boatB, boat, h, true);
  assert.ok(boatA.vx > early,
    'boats keep their independent original impact behavior');
}
console.log('Vehicle collisions: first-hit velocity follows a multi-tick crash pulse.');




// Check direct-grid, offshore and upper-floor strips against an ordered
// reference, including empty rebuilds that recycle a strip in another region.
{
  type Point = { id: number; x: number; y: number };
  const hash = new SpatialHash<Point>();
  const cell = (n: number) => Math.floor(n / 16);
  const points = [-257, -16, -0.1, 0, 15.9, 16, 255.9, 256, 375, 400, 496, 511.9, 512, 4095.9, 4096, 9000];
  for (let round = 0; round < 4; round++) {
    hash.clear();
    const rows: Point[] = [];
    for (const x of points) for (const y of points) {
      if (round === 1 || (round === 2 && x >= 0 && x < 4096)) continue;
      for (let i = 0; i < 2; i++) {
        const p = { id: rows.length, x, y };
        rows.push(p);
        hash.insert(p, x, y);
      }
    }
    for (const x of points) for (const y of points) for (const r of [0, 12, 108, 125, 257]) {
      const expected = rows.filter(p => cell(p.x) >= cell(x-r) && cell(p.x) <= cell(x+r) &&
        cell(p.y) >= cell(y-r) && cell(p.y) <= cell(y+r))
        .sort((a,b) => cell(a.y)-cell(b.y) || cell(a.x)-cell(b.x));
      const ids: number[] = [];
      hash.query(x, y, r, p => ids.push(p.id));
      assert.deepEqual(ids, expected.map(p => p.id));
      ids.length = 0;
      hash.query(x, y, r, p => ids.push(p.id), p => p, r*r);
      assert.deepEqual(ids, expected.filter(p => (p.x-x)**2 + (p.y-y)**2 <= r*r).map(p => p.id));
    }
  }
}

// A five-car pileup can take many waves. Check that same-cell shifts do
// not rebuild the entire fleet and that a cross-cell push is visible at once.
{
  for (const start of [1000, 1024.1]) {
    const cars = Array.from({ length: 5 }, (_, i) => vehicle(i+1, start + i * (L - .55)));
    const w = fakeWorld(...cars);
    let builds = 0;
    const clear = w.vehHash.clear.bind(w.vehHash);
    w.vehHash.clear = () => { builds++; clear(); };
    resolveContacts(w);
    assert.ok(builds < 8, 'repeated waves reuse the vehicle index');
    if (start === 1024.1) assert.ok(cars[0].body.x < 1024, 'first car crossed the strip boundary');
    for (const v of cars) {
      const ids: number[] = [];
      w.vehHash.query(v.body.x, v.body.y, 0, o => ids.push(o.id));
      assert.deepEqual(ids, cars.filter(o => Math.floor(o.body.x/16) === Math.floor(v.body.x/16)).map(o => o.id));
    }
  }
}
console.log('Spatial query parity and collision wave membership passed.');
