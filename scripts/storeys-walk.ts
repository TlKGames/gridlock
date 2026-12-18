// Headless check that every story can be walked (world/storeys.ts, world/floors.ts): in every
// building with floors, from the street door to the stairs (and the elevator); on every floor, from
// the stairs to the elevator, every room's doorway and into every room; and in one building of each
// kind, up the stairs floor by floor to the top and back down. `npx tsx scripts/storeys-walk.ts`
export {};
const { Room } = await import('../src/server/room');
const { DIR_VEC } = await import('../src/shared/world/cityTypes');
const { floorOf } = await import('../src/shared/world/levels');
const { stairwellOn } = await import('../src/shared/world/stairs');
type Interior = import('../src/shared/world/interiors').Interior;
type Pt = { x: number; y: number };
type R = { x0: number; y0: number; x1: number; y1: number };

let failures = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++; };

const room = new Room('WALK', 606);
room.stop();
const joined = room.join('Climber', { send: () => {}, close: () => {} });
if (typeof joined === 'string') throw new Error(joined);
const pl = joined;
room.stop();
const w = room.world, city = w.city, statics = w.statics, me = w.peds.get(pl.pid)!;

/** Every target a walker (0.3 m) can reach from `from`, searching a grid over `r` round the walls. */
function reaches(r: R, from: Pt, targets: Pt[]): boolean[] {
  const S = 0.25, nx = Math.ceil((r.x1 - r.x0) / S) + 2, ny = Math.ceil((r.y1 - r.y0) / S) + 2;
  const cell = (p: Pt) => [Math.floor((p.x - r.x0) / S) + 1, Math.floor((p.y - r.y0) / S) + 1];
  const free = (cx: number, cy: number) => cx >= 0 && cy >= 0 && cx < nx && cy < ny && !statics.resolveCircle({ x: r.x0 + (cx - 0.5) * S, y: r.y0 + (cy - 0.5) * S }, 0.3);
  const [sx, sy] = cell(from), seen = new Uint8Array(nx * ny), queue = [[sx, sy]];
  seen[sx * ny + sy] = 1;
  while (queue.length) {
    const [cx, cy] = queue.pop()!;
    for (const [dx, dy] of DIR_VEC) {
      const x = cx + dx, y = cy + dy;
      if (x >= 0 && y >= 0 && x < nx && y < ny && !seen[x * ny + y] && free(x, y)) { seen[x * ny + y] = 1; queue.push([x, y]); }
    }
  }
  return targets.map((t) => {
    const [tx, ty] = cell(t);
    for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) { const x = tx + dx, y = ty + dy; if (x >= 0 && y >= 0 && x < nx && y < ny && seen[x * ny + y]) return true; }
    return false;
  });
}

const { ride } = await import('../src/server/game/systems/lifts');
const {footMove}=await import('../src/server/game/systems/parkour');
const barns = city.interiors.filter(i => i.layout === 'barn');
check(barns.length > 0, 'barn lofts exist');
for (const barn of barns) {
  const k = city.interiors.indexOf(barn);
  if (!barn.lift || barn.floors.length !== 1) throw Error('Missing ladder or loft in barn ' + k);
  me.body.x = barn.lift.x; me.body.y = barn.lift.y;
  const traverse=(to:number)=>{
    const from=floorOf(me.body.x);
    if(ride(w,pl,k,to)!==null||!me.move)return false;
    let ticks=0;
    while(me.move&&ticks++<180){
      if(floorOf(me.body.x)!==from)return false;
      footMove(w,me,false,0,0,0,1/30);
    }
    return ticks>30&&!me.move&&floorOf(me.body.x)===to;
  };
  check(traverse(1)&&traverse(0), 'climb and descend barn ladder ' + k);
}
const tall = city.interiors.filter(i => i.floors.length > 0 && i.layout !== 'barn');
const kind = (i: Interior) => `${i.generic ? '' : 'place:'}${i.layout}`;
const bad = new Map<string, number>();
const first = new Map<string, number>();
const miss = (i: Interior, what: string) => {
  const key = `${kind(i)} ${what}`;
  bad.set(key, (bad.get(key) ?? 0) + 1);
  if (!first.has(key)) first.set(key, city.interiors.indexOf(i));
};
let rooms = 0, floors = 0;
const t0 = performance.now();
for (const i of tall) {
  // Ground: in from the street door to the stairs' landing and the elevator.
  const [fx, fy] = DIR_VEC[city.buildings[i.building]?.front ?? city.lots[i.place.lot].front];
  const door = { x: i.place.x - fx * 1.2, y: i.place.y - fy * 1.2 };
  const [toStairs, toLift] = reaches(i.room, door, [i.stairs!.landing, i.lift!]);
  if (!toStairs) miss(i, 'street door to stairs');
  if (!toLift) miss(i, 'street door to elevator');
  for (const fl of i.floors) {
    floors++;
    const into = fl.doors.map((d) => ({ x: d.x + Math.cos(d.angle) * 1.4, y: d.y + Math.sin(d.angle) * 1.4 }));
    const got = reaches(fl.rect, fl.stairs!.landing, [fl.lift, ...fl.doors, ...into]);
    rooms += fl.doors.length;
    if (!got[0]) miss(i, 'stairs to elevator');
    got.slice(1, 1 + fl.doors.length).forEach((ok) => { if (!ok) miss(i, 'stairs to a room door'); });
    got.slice(1 + fl.doors.length).forEach((ok) => { if (!ok) miss(i, `into a ${fl.use} room`); });
  }
}
console.log(`  searched ${tall.length} buildings, ${floors} floors, ${rooms} rooms in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
check(bad.size === 0, `every floor's stairs, elevator and rooms reached${bad.size ? ': not ' + [...bad].map(([k, n]) => `${k} (${n}, e.g. interior ${first.get(k)})`).join('; ') : ''}`);
const uses = new Map<string, number>();
for (const i of tall) for (const fl of i.floors) uses.set(fl.use, (uses.get(fl.use) ?? 0) + 1);
check(['offices', 'flats', 'storeroom', 'wards', 'house'].every((u) => uses.has(u)), `floors by use: ${[...uses].map(([u, n]) => `${u} ${n}`).join(', ')}`);

/** Walks toward a point for up to `seconds`, input through the queue like a client's. */
let seq = 1;
function walkTo(to: Pt, seconds: number): void {
  const f0 = floorOf(me.body.x);
  for (let t = 0; t < seconds * 30 && floorOf(me.body.x) === f0; t++) {
    const dx = to.x - me.body.x, dy = to.y - me.body.y, d = Math.hypot(dx, dy);
    if (d < 0.2) return;
    me.hp = me.spec.hp; pl.bustT = 0; pl.heat = 0; pl.wanted = 0;
    pl.queue.push([seq++, dx / d, dy / d, 0, 0, 0, 0, pl.last[7]]);
    room.tick();
  }
}
/** Up from floor f's landing: the flight up, round the half-landing onto the next floor's flight. */
function climb(i: Interior, f: number): void {
  const s = stairwellOn(i, f)!, fl = s.flight;
  const up = (k: number, side: number) => ({ x: fl.foot.x + fl.dir.x * k + fl.across.x * side, y: fl.foot.y + fl.dir.y * k + fl.across.y * side });
  walkTo(s.landing, 3);
  walkTo(up(-0.3, -0.55), 3);
  walkTo(up(fl.run + 0.45, -0.55), 4);
  walkTo(up(fl.run + 0.45, 0.55), 2);
  const next = stairwellOn(i, f + 1);
  if (next) walkTo(next.landing, 4);
}
/** Down from floor f's landing onto floor f - 1's. */
function descend(i: Interior, f: number): void {
  const s = stairwellOn(i, f)!, fl = s.flight;
  const at = (k: number, side: number) => ({ x: fl.foot.x + fl.dir.x * k + fl.across.x * side, y: fl.foot.y + fl.dir.y * k + fl.across.y * side });
  walkTo(s.landing, 3);
  walkTo(at(-0.3, 0.55), 3);
  walkTo(at(fl.run + 0.45, 0.55), 4);
  walkTo(at(fl.run + 0.45, -0.55), 2);
  walkTo(stairwellOn(i, f - 1)!.landing, 4);
}
// One of each kind, the tallest: up to the top and back down.
const sample = new Map<string, Interior>();
for (const i of tall) { const k = kind(i); if (!sample.has(k) || sample.get(k)!.floors.length < i.floors.length) sample.set(k, i); }
for (const [k, i] of sample) {
  const n = i.floors.length;
  me.body.x = i.stairs!.landing.x; me.body.y = i.stairs!.landing.y; me.body.alt = 0;
  let worst = 0, last = 0;
  for (let f = 0; f < n; f++) {
    climb(i, f);
    if (floorOf(me.body.x) !== f + 1) break;
  }
  const top = floorOf(me.body.x);
  for (let f = top; f > 0; f--) {
    descend(i, f);
    if (floorOf(me.body.x) !== f - 1) break;
  }
  void worst; void last;
  check(top === n && floorOf(me.body.x) === 0, `${k}: up the stairs to floor ${top} of ${n} and back down to floor ${floorOf(me.body.x)}`);
}
console.log(failures ? `${failures} check(s) failed` : 'all story walking checks passed');
process.exit(failures ? 1 : 0);
