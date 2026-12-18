// Headless check of walk-in places: every one has a door gap a person fits through and a car doesn't,
// walls you can't walk through, a counter you can reach from the door, a clerk, business at the
// counter (the gun shop sells there), and bullets stopped by the walls. `npx tsx scripts/interiors.ts`
export {};
const { Room } = await import('../src/server/room');
const { doorOf, streetGoal, doorway } = await import('../src/server/game/ai/doors');
const { SERVICES, VEHICLES } = await import('../src/shared/packs');
const { stepFoot } = await import('../src/shared/sim/physics');
const { DIR_VEC } = await import('../src/shared/world/cityTypes');

let failures = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++; };

const room = new Room('INTR', 606);
room.stop();
const pl = room.join('Walker', { send: () => {}, close: () => {} });
if (typeof pl === 'string') throw new Error(pl);
room.stop();
const w = room.world, city = w.city, statics = w.statics;
const me = w.peds.get(pl.pid)!;
check(city.interiors.length >= 20, `walk-in places: ${city.interiors.length}`);
check(city.interiors.every((i) => i.place.counter && i.walls.length >= 5), 'each has a shell and a counter');

check(city.interiors.every((i) => {
  if (i.building < 0) return i.layout === 'barn' && !!i.model && !!i.door;
  const b = city.buildings[i.building].rect;
  const offsets = [i.room.x0 - b.x0, i.room.y0 - b.y0, b.x1 - i.room.x1, b.y1 - i.room.y1];
  return offsets.every((offset) => Math.abs(offset - 0.3) < 1e-6);
}), 'every ground floor reaches all four exterior walls');

/** Walks a person body from a to b in small steps; returns where they end up. */
function walk(from: { x: number; y: number }, to: { x: number; y: number }, seconds = 12): { x: number; y: number } {
  const b = { x: from.x, y: from.y, angle: 0, vx: 0, vy: 0, av: 0, alt: 0 };
  for (let t = 0; t < seconds * 30; t++) {
    const dx = to.x - b.x, dy = to.y - b.y, d = Math.hypot(dx, dy);
    if (d < 0.3) break;
    stepFoot(b, { mx: dx / d, my: dy / d, throttle: 0, steer: 0, handbrake: false, sprint: false, aimAngle: null } as never, 4, 1 / 30, statics);
  }
  return { x: b.x, y: b.y };
}
const inRect = (p: { x: number; y: number }, r: { x0: number; y0: number; x1: number; y1: number }) => p.x > r.x0 && p.x < r.x1 && p.y > r.y0 && p.y < r.y1;

// Grounds models supply a door directly. Farm buildings can have their own frontage.
function entry(i: (typeof city.interiors)[number]) {
  if (i.door) return { ...i.door, x: i.door.x + i.door.fx * 0.9, y: i.door.y + i.door.fy * 0.9 };
  const [fx, fy] = DIR_VEC[city.buildings[i.building].front ?? city.lots[i.place.lot].front];
  return { x: i.place.x, y: i.place.y, fx, fy };
}
// Compare runtime routing with the generated entrance, including lots with multiple buildings.
check(city.interiors.every(i => {
  const expected = entry(i), d = doorOf(w, i);
  const x = (i.room.x0 + i.room.x1) / 2, y = (i.room.y0 + i.room.y1) / 2;
  const goal = streetGoal(w, x, y);
  const exit = doorway(w, { ...me, body: { ...me.body, x, y } }, x + 60, y + 60);
  return d.fx === expected.fx && d.fy === expected.fy &&
    Math.hypot(d.x - expected.x, d.y - expected.y) <= 1.6 &&
    goal.indoors && !!exit && Math.hypot(exit.x - d.x, exit.y - d.y) < 3;
}), 'drivers and walkers route through each interior’s own entrance');

let walkedIn = 0, reached = 0, walled = 0;
for (const i of city.interiors) {
  const door = entry(i), c = i.counter, { fx, fy } = door;
  // From outside the door: straight in through the gap, then over to the counter.
  const inside = walk(door, { x: door.x - fx * 2.6, y: door.y - fy * 2.6 });
  if (inRect(inside, i.room)) walkedIn++;
  const at = walk(inside, c);
  // Straight over, or (round a partition or the stairwell) by a way round.
  if (Math.hypot(at.x - c.x, at.y - c.y) < 1.2 || reachable(i, c)) reached++;
  // The other three sides are walls: a ray out from the middle of the room hits each before it leaves.
  const r = i.room, m = { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 };
  const sides = DIR_VEC.filter(([x, y]) => x !== fx || y !== fy);
  if (sides.every(([x, y]) => statics.raycast(m.x, m.y, m.x + x * Math.max(40,(r.x1-r.x0)/2+1), m.y + y * Math.max(40,(r.y1-r.y0)/2+1), 1.0))) walled++;
}
check(walkedIn === city.interiors.length, `walk in through the door (${walkedIn}/${city.interiors.length})`);
check(reached === city.interiors.length, `reach the counter from the door (${reached}/${city.interiors.length})`);
check(walled === city.interiors.length, `walls on the other three sides (${walled}/${city.interiors.length})`);

// A car doesn't fit through the door gap (1.6 m): check passenger cars, excluding single-seat equipment such as baggage tractors.
const narrowest = Math.min(...VEHICLES.filter((v) => v.movement === 'wheels' && v.seats >= 2).map((v) => v.width));
check(1.6 < narrowest, `door gaps (1.6 m) keep passenger cars out (narrowest car ${narrowest} m)`);

// Bullets: through the door a shot gets in (the walls are checked by the rays above).
const i0 = city.interiors[0];
const throughDoor = statics.raycast(i0.place.x, i0.place.y, (i0.place.x + i0.counter.x) / 2, (i0.place.y + i0.counter.y) / 2, 1);
check(!throughDoor, 'a shot through the door gets in');

// Doing business at the counter: the gun shop sells there.
const gs = city.interiors.find((i) => SERVICES[i.place.spec]?.verb === 'gunshop' && !i.property)!;
me.body.x = gs.counter.x; me.body.y = gs.counter.y;
pl.cash = 10000;
me.armor = 0;
check(room.econ.buy(pl, 'armor', '', gs.place.id) === null && me.armor === 100, 'buying armor at the gun shop counter');

// A clerk turns up behind the counter once a player is near.
me.body.x = gs.place.x; me.body.y = gs.place.y;
for (let t = 0; t < 30 * 3; t++) room.tick();
const clerk = [...w.peds.values()].find((p) => Math.hypot(p.body.x - gs.clerk.x, p.body.y - gs.clerk.y) < 1.5 && !p.player);
check(!!clerk, 'a clerk stands behind the counter');

const diners = city.interiors.filter(i => i.layout === 'diner');
check(diners.length > 0 && diners.every(i => i.props.some(p => p.kind === 'counter')), 'diner counters survive stairwell cutouts');

// The car dealer's showroom: the dealership is done at the sales desk in its office, at the back.
const dealers = city.services.filter((s) => SERVICES[s.spec].verb === 'dealer');
const showrooms = city.interiors.filter((i) => i.layout === 'showroom');
/** Whether a person (r 0.3) can get from just inside the street door to `to`, round partitions (0.25 m grid). */
function reachable(i: (typeof city.interiors)[number], to: { x: number; y: number }): boolean {
  const { x, y, fx, fy } = entry(i), r = i.room, S = 0.25;
  const nx = Math.ceil((r.x1 - r.x0) / S), ny = Math.ceil((r.y1 - r.y0) / S);
  const cell = (p: { x: number; y: number }) => [Math.floor((p.x - r.x0) / S), Math.floor((p.y - r.y0) / S)];
  const free = (cx: number, cy: number) => cx >= 0 && cy >= 0 && cx < nx && cy < ny && !statics.resolveCircle({ x: r.x0 + (cx + 0.5) * S, y: r.y0 + (cy + 0.5) * S }, 0.3);
  const [sx, sy] = cell({ x: x - fx * 1.2, y: y - fy * 1.2 }), [tx, ty] = cell(to);
  const seen = new Set([sx * 10000 + sy]), queue = [[sx, sy]];
  while (queue.length) {
    const [cx, cy] = queue.pop()!;
    if (Math.abs(cx - tx) <= 1 && Math.abs(cy - ty) <= 1) return true;
    for (const [dx, dy] of DIR_VEC) {
      const k = (cx + dx) * 10000 + cy + dy;
      if (!seen.has(k) && free(cx + dx, cy + dy)) { seen.add(k); queue.push([cx + dx, cy + dy]); }
    }
  }
  return false;
}
check(showrooms.length === dealers.length && showrooms.every((i) => i.props.some((p) => p.kind === 'desk') && reachable(i, i.counter)),
  `every dealership is a walk-in showroom, its sales desk reached from the door (${showrooms.length}/${dealers.length})`);
// Every place's counter and clerk's spot can be walked to round the furniture (the clerk comes in by
// the street door too), and nothing solid stands on either.
const places = city.interiors.filter((i) => !i.generic && !i.vault);
const stuck = places.filter((i) => !reachable(i, i.counter) || !reachable(i, i.clerk) || !!statics.resolveCircle({ x: i.clerk.x, y: i.clerk.y }, 0.3));
check(stuck.length === 0, `counter and clerk's spot reached from the door in every place (${places.length - stuck.length}/${places.length}${stuck.length ? `; not: ${[...new Set(stuck.map((i) => i.layout))].join(', ')}` : ''})`);
const desks = city.interiors.filter((i) => i.desk);
check(desks.length > 0 && desks.every((i) => reachable(i, i.desk!)), `owners reach the desk in the back room from the door (${desks.length})`);
const bank = city.interiors.find((i) => i.vault);
check(!!bank && !reachable(bank, bank.vault!.cash[0]), '(but nobody walks into a shut vault: the search does stop at walls)');
const sd = showrooms[0];
me.body.x = sd.counter.x; me.body.y = sd.counter.y; pl.cash = 1e6;
const model = SERVICES[sd.place.spec].stock![0];
const sold = room.econ.buy(pl, 'vehicle', model, sd.place.id);
check(sold === null, `buying a ${model} at the sales desk (${sold ?? 'sold'})`);

console.log(failures ? `${failures} check(s) failed` : 'all interior checks passed');
process.exit(failures ? 1 : 0);
