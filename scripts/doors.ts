// Headless check of doors (world/doors.ts, world/doorState.ts, server systems/doorways.ts): every
// walk-in place has a street door; a shut door blocks walking and sight but not a probe for a way;
// walking into it swings it open away from you and you go through; the server shuts it again once
// nobody's in it and tells everyone; a staff-only door stays shut to a player and opens to staff;
// the action key opens and shuts the door in front of you. `npx tsx scripts/doors.ts`
export {};
process.env.GRIDLOCK_DATA = 'data-smoke/doors';
const { Room } = await import('../src/server/room');
const { stepFoot } = await import('../src/shared/sim/physics');
const { DoorWorld } = await import('../src/shared/world/doorState');

let failures = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++; };

const room = new Room('DOOR', 606);
room.stop();
const sent: number[][] = [];
const pl = room.join('Doorman', { send: (m: string) => { const o = JSON.parse(m); if (o.t === 'doors') sent.push(o.open); }, close: () => {} });
if (typeof pl === 'string') throw new Error(pl);
room.stop();
const w = room.world, city = w.city, doors = w.statics.doors;
const me = w.peds.get(pl.pid)!;

const list = doors.list;
// Crossing the direct lookup boundary must preserve row, column and
// insertion order, and the exact inclusive range within a cell.
for (const edge of [0, 4096]) {
  const sample = [[1, 1], [-1, -1], [0, 0], [-1, 0], [2, 0], [0, -1]]
    .map(([x, y], id) => ({ ...list[0], id, x: edge + x, y: edge + y }));
  const seen: number[] = [];
  new DoorWorld(sample).near(edge, edge, 1, d => seen.push(d.id));
  check(seen.join(',') === '1,5,3,0,2', `door query across ${edge} m`);
}
check(list.length > city.interiors.length, `doors: ${list.length} in ${city.interiors.length} rooms`);
const places = city.interiors.filter((i) => !i.generic);
check(places.every((i) => list.some((d) => d.k === city.interiors.indexOf(i) && d.street)), 'every walk-in place has a street door');
const locked = list.filter((d) => d.locked);
check(locked.length > 0, `staff-only doors: ${locked.length}`);
check(list.some((d) => d.roof), `roof doors: ${list.filter((d) => d.roof).length}`);
check(list.every((d) => d.sliding ? Math.abs(d.half-1.8)<1e-6 : d.half > 0.3 && d.half < 1.35), 'every doorway is door-wide');

type Pt = { x: number; y: number };
const n = (d: (typeof list)[number]) => ({ x: -d.uy, y: d.ux });
/** A point `out` meters off door d's wall (along its normal), `along` along it. */
const off = (d: (typeof list)[number], out: number, along = 0): Pt => ({ x: d.x + n(d).x * out + d.ux * along, y: d.y + n(d).y * out + d.uy * along });
/** Walks a body from a to b; `key` as a non-player. */
function walk(from: Pt, to: Pt, key: boolean, seconds = 4): Pt {
  const b = { x: from.x, y: from.y, angle: 0, vx: 0, vy: 0, av: 0, alt: 0 };
  for (let t = 0; t < seconds * 30; t++) {
    const dx = to.x - b.x, dy = to.y - b.y, d = Math.hypot(dx, dy);
    if (d < 0.2) break;
    stepFoot(b, { mx: dx / d, my: dy / d, throttle: 0, steer: 0, handbrake: false, sprint: false, aimAngle: null } as never, 4, 1 / 30, w.statics, key);
  }
  return { x: b.x, y: b.y };
}
const tick = (s: number) => { for (let t = 0; t < s * 30; t++) room.tick(); };

// A shop's street door.
const front = list.find((d) => d.street && !city.interiors[d.k].generic && city.interiors[d.k].layout === 'shop')!;
check(!doors.swing[front.id], 'the street door starts shut');
const i = city.interiors[front.k];
const inRoom = (p: Pt) => p.x > i.room.x0 && p.x < i.room.x1 && p.y > i.room.y0 && p.y < i.room.y1;
const inSide = inRoom(off(front, 1)) ? 1 : -1;
// Shut: walls stop sight through it, a probe for a way doesn't count it, someone can't stand in it.
const ray = w.statics.raycast(off(front, -2 * inSide).x, off(front, -2 * inSide).y, off(front, 2 * inSide).x, off(front, 2 * inSide).y, 1.2);
check(!!ray, 'a shut door stops sight');
check(!w.statics.raycast(off(front, -2 * inSide).x, off(front, -2 * inSide).y, off(front, 2 * inSide).x, off(front, 2 * inSide).y, 1.2, false), 'a probe for a way through ignores it');
const stand = { x: front.x, y: front.y };
check(!!w.statics.resolveCircle(stand, 0.35, 0, true), 'a shut door is solid to a walker');
// Walk in from the street: it opens away from you, you go through.
const inside = walk(off(front, -2.5 * inSide), off(front, 2 * inSide), false);
check(inRoom(inside), 'walked in through the street door');
check(doors.swing[front.id] === inSide, 'it swung in, away from you');
check(!w.statics.raycast(off(front, -2 * inSide).x, off(front, -2 * inSide).y, off(front, 2 * inSide).x, off(front, 2 * inSide).y, 1.2), 'open, you see through it');
// The server shuts it once nobody's there, and says so.
me.body.x = inside.x; me.body.y = inside.y;
sent.length = 0;
tick(3);
check(!doors.swing[front.id], 'it swings shut after you');
check(sent.length > 0 && !sent[sent.length - 1].some((e) => e >> 1 === front.id), 'everyone is told it shut');
// Walking out again: it swings out this time.
const out = walk(inside, off(front, -2.5 * inSide), false);
check(!inRoom(out) && doors.swing[front.id] === -inSide, 'walked out, the door swinging out');
tick(3);

// A staff-only door: shut to a player (who rattles it), open to staff.
const staff = locked.find((d) => !city.interiors[d.k].generic)!;
const si = city.interiors[staff.k];
const pub = Math.sign((si.counter.x - staff.x) * n(staff).x + (si.counter.y - staff.y) * n(staff).y) || 1;
doors.rattled = -1;
const tried = walk(off(staff, 1.5 * pub), off(staff, -2 * pub), false, 3);
check(!doors.swing[staff.id] && DoorWorld.local(staff, tried.x, tried.y).across * pub > 0, `a player can't get through the ${si.layout}'s staff door`);
check(doors.rattled === staff.id, 'it rattles');
const clerk = walk(off(staff, 1.5 * pub), off(staff, -2 * pub), true, 3);
check(DoorWorld.local(staff, clerk.x, clerk.y).across * pub < 0, 'staff go through it');
tick(3);

// The action key: in front of a shut door it opens; again, it shuts.
me.body.x = off(front, -1 * inSide).x; me.body.y = off(front, -1 * inSide).y;
me.body.angle = Math.atan2(front.y - me.body.y, front.x - me.body.x);
check(w.useDoor(me) && doors.swing[front.id] === inSide, 'the action key opens the door in front of you');
check(w.useDoor(me) && !doors.swing[front.id], 'and shuts it again');

const sliding = list.filter(d => d.sliding);
check(sliding.length > 0 && sliding.length === city.interiors.filter(i => i.layout==='stalls').length,
  'one wide sliding entry per field barn');
const barn = sliding[0], address = city.interiors[barn.k].place;
const sign = Math.sign(DoorWorld.local(barn,address.x,address.y).across);
const outside = off(barn, sign*1.2), through = off(barn,-sign*3);
const stopped = walk(outside,through,false,1);
check(!doors.swing[barn.id] && DoorWorld.local(barn,stopped.x,stopped.y).across*sign>0, 'walking into a closed barn does not open it');
Object.assign(me.body, outside, {angle: Math.atan2(barn.y-outside.y,barn.x-outside.x)});
check(w.useDoor(me) && !!doors.swing[barn.id], 'use key slides barn doors open');
check(!list.some(d=>d.k===barn.k && d!==barn), 'no phantom doors across the stall aisle');
const end = walk(outside,through,false,2);
check(Math.hypot(end.x-through.x,end.y-through.y)<.3, 'clear passage through barn');
check(w.useDoor(me) && !doors.swing[barn.id], 'use key closes barn doors');

console.log(failures ? `${failures} check(s) failed` : 'all door checks passed');
process.exit(failures ? 1 : 0);
