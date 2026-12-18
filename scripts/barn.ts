import {footMove} from '../src/server/game/systems/parkour';
// Headless checks of the walk-in ranch barn (world/barnLayout.ts): an interior on the ranch's grounds,
// its aisle open at the end and walled down the sides, the stalls shut, the tack room's door out to
// the yard and its doorway onto the aisle, the tack counter inside, the ladder up to the hay loft
// and back down, AI's way in, the staff at work inside, horses bought at the tack counter.
// `npx tsx scripts/barn.ts`
import { rmSync } from 'node:fs';
process.env.GRIDLOCK_DATA = 'data-smoke/barn';
rmSync('data-smoke/barn', { recursive: true, force: true });
const { Room } = await import('../src/server/room');
const { RULES } = await import('../src/shared/packs');
const { ride } = await import('../src/server/game/systems/lifts');
const { doorOf } = await import('../src/server/game/ai/doors');
const { doorsOf } = await import('../src/shared/world/doors');
const { floorOf } = await import('../src/shared/world/levels');

let failures = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++; };

const room = new Room('BARN', RULES.citySeed);
room.stop();
const pl = room.join('Rider', { send: () => {}, close: () => {} });
if (typeof pl === 'string') throw new Error(pl);
room.stop();
const w = room.world, me = w.peds.get(pl.pid)!;
const g = (w.city.grounds ?? []).find((x) => x.kind === 'ranch');
const k = w.city.interiors.findIndex((i) => i.layout === 'barn' && i.place.id === g?.place);
const i = w.city.interiors[k];
check(!!g && k >= 0, 'the ranch has a barn to walk into');
if (g && i) {
  const place = w.city.services[g.place], r = i.room;
  const inside = (p: { x: number; y: number }, m = 0) => p.x > r.x0 - m && p.x < r.x1 + m && p.y > r.y0 - m && p.y < r.y1 + m;
  /** Nothing in the way (a door leaf swings open, so it doesn't count). */
  const clear = (a: { x: number; y: number }, b: { x: number; y: number }) => !w.statics.raycast(a.x, a.y, b.x, b.y, 1.0, false);
  const mid = { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 }, { out, along } = g.rooms![0];
  const at = (x: number, y: number) => ({ x: mid.x + out.x * x + along.x * y, y: mid.y + out.y * x + along.y * y });
  console.log(`${place.name}: barn ${(r.x1 - r.x0).toFixed(1)} x ${(r.y1 - r.y0).toFixed(1)} m, ${i.walls.length} walls, ${i.props.length} props`);
  // The way in, and what's walled.
  const d = i.door!;
  check(!!d && clear({ x: d.x + d.fx * 6, y: d.y + d.fy * 6 }, mid), 'in through the big doors and down the aisle');
  check(clear(at(0, -12), at(0, 12)), 'the aisle runs the length of it');
  check(!clear(at(-9, 6), at(-4, 6)), 'the back wall is solid');
  check(!clear(at(0, 6), at(-4, 6)), 'a stall is shut off the aisle');
  check(clear(at(9, 0), at(5, 0)) && clear(at(5, 0), place.counter!) && inside(place.counter!), 'in from the yard by the tack room door, to the counter inside');
  check(clear(at(0, 0), at(4, 0)), 'the tack room opens onto the aisle');
  check(Math.hypot(place.x - at(7.7, 0).x, place.y - at(7.7, 0).y) < 0.5, 'the ranch\'s door is the tack room\'s');
  const doors = doorsOf(w.city).filter((x) => x.k === k);
  check(doors.length === 2 && doors.some((x) => x.street), `door leaves in the tack room's two doorways (${doors.length})`);
  check(doorOf(w, i) === d, 'AI comes and goes by the big doors');
  // Staff at work inside: the second hand, the stable hand and the vet.
  check([1, 2, 3].every((n) => inside(g.work![n])), 'ranch hands, the stable hand and the vet work inside');
  // Up the ladder to the loft and back.
  const climb=(floor:number)=>{
    if(ride(w,pl,k,floor)!==null||!me.move)return false;
    const start=floorOf(me.body.x);
    for(let n=0;n<150&&me.move;n++){
      if(floorOf(me.body.x)!==start)return false;
      footMove(w,me,false,0,0,0,1/30);
    }
    return !me.move;
  };
  me.body.x = i.lift!.x; me.body.y = i.lift!.y;
  check(climb(1) && floorOf(me.body.x) === 1, 'up the ladder into the hay loft');
  const loft = i.floors[0];
  check(Math.abs(me.body.x - loft.lift.x) < 0.01 && !w.statics.raycast(me.body.x, me.body.y, me.body.x + along.x * 4, me.body.y + along.y * 4, 1.0), 'standing in the loft, room to walk');
  check(climb(0) && floorOf(me.body.x) === 0 && inside(me.body), 'and back down');
  // A horse bought at the tack counter.
  pl.cash = 100000;
  me.body.x = place.counter!.x; me.body.y = place.counter!.y;
  const err = room.econ.buy(pl, 'vehicle', 'quarter_horse', place.id);
  check(err === null, `bought a horse at the tack counter (${err ?? 'ok'})`);
}
console.log(failures ? `${failures} FAILED` : 'all passed');
process.exit(failures ? 1 : 0);
