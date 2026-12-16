// Headless checks of races at the speedway (docs/SPEEDWAY.md slice 2; server systems/races.ts,
// raceGrid.ts, raceDriver.ts; shared/race.ts): the lap tracker counts a lap only over the line with
// every sector gate on the way, never a cut or backing over it; the best-laps board keeps each
// driver's best, fastest first; a computer driver gets around every course in a sensible time
// without leaving it; and a race in a room: started at the counter and announced, entered by a
// second player, the field lined up on the grid, the green, laps timed, the purse paid, the board
// kept with the room's save and the computer drivers cleared away after.
// `npx tsx scripts/races.ts`
export {};
import { rmSync } from 'node:fs';
const DATA = `data-smoke/races-${process.pid}`;
process.env.GRIDLOCK_DATA = DATA;
rmSync(DATA, { recursive: true, force: true });
const { sanitizeCharacter } = await import('../src/server/characters');
const { Room } = await import('../src/server/room');
const { RULES, SERVICES, UNIVERSE, VEHICLES, vehicleIndex } = await import('../src/shared/packs');
const { newTracker, track, onBoard, lapClock, distance } = await import('../src/shared/race');
const { circuitSpec, toCircuit } = await import('../src/shared/world/circuit');
const { worldLine } = await import('../src/server/game/systems/raceGrid');
const { cornerSpeeds, raceControls } = await import('../src/server/game/systems/raceDriver');
const { emptyControls, stepVehicle } = await import('../src/shared/sim/physics');

let failures = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++; };
const DT = 1 / 30;

const room = new Room('RACE', RULES.citySeed);
room.stop();
const w = room.world, site = w.city.circuits![0], spec = circuitSpec(site), racing = spec.racing!;
const [oval, infield] = site.courses;

{
  // The tracker, along the oval's own points.
  const n = oval.pts.length, t = newTracker(n - 6, 0);
  let laps = 0, now = 0;
  for (let k = 0; k < 2 * n + 10; k += 2) { now += 0.1; if (track(t, oval, ...oval.pts[(n - 6 + k) % n], now) > 0) laps++; }
  check(laps === 2 && t.lap === 2, `around the oval from the grid: over the line three times, two laps (${laps})`);
  // Off the grid: the car that's over the line leads the one still behind it.
  const front = newTracker(n - 2, 0), back2 = newTracker(n - 8, 0);
  for (const i of [0, 2, 4]) track(front, oval, ...oval.pts[i], 1);
  track(back2, oval, ...oval.pts[n - 6], 1);
  check(distance(front, oval) > distance(back2, oval) && front.lap === 0, `off the grid, over the line leads behind it (${distance(front, oval).toFixed(0)} m, ${distance(back2, oval).toFixed(0)} m)`);
  // A lap, then backing over the line and coming forward over it again: no second lap.
  const b = newTracker(n - 6, 0);
  let first = 0, back = 0, clock = 0;
  for (let k = 0; k <= n + 12; k += 2) if (track(b, oval, ...oval.pts[(n - 6 + k) % n], clock += 0.1) > 0) first++;
  for (let k = 2; k <= 20; k += 2) track(b, oval, ...oval.pts[(6 - k + n) % n], clock += 0.1);
  for (let k = 0; k <= 40; k += 2) if (track(b, oval, ...oval.pts[(n - 14 + k) % n], clock += 0.1) > 0) back++;
  check(first === 1 && back === 0 && b.lap === 1, `a lap, then backing over the line and coming on again doesn't count another (${first}, ${back})`);
  // The Infield Course, cut by staying on the oval: the line's lost, and no lap.
  const m = infield.pts.length, c = newTracker(m - 6, 0);
  let cut = 0;
  for (let lap = 0; lap < 2; lap++) for (let k = 0; k < n; k += 2) if (track(c, infield, ...oval.pts[k], k) > 0) cut++;
  check(cut === 0 && c.lap === 0, 'cutting the infield on the oval counts no laps');
}
{
  const board: [string, number][] = [];
  for (const [name, ms] of [['A', 60000], ['B', 58000], ['A', 59000], ['A', 61000], ['C', 70000], ['D', 65000], ['E', 64000], ['F', 66000], ['G', 80000]] as [string, number][]) onBoard(board, name, ms);
  check(board.map(([n]) => n).join('') === 'BAEDF' && board[1][1] === 59000, `the board: each driver's best, fastest first, five long (${board.map(([n, ms]) => `${n} ${lapClock(ms)}`).join(', ')})`);
}

// A computer driver alone on each course, in the car the course lends: a lap in a sensible time.
for (const line of site.courses) {
  const pts = worldLine(site, line), car = VEHICLES[vehicleIndex(racing.cars[line.kind])], n = pts.length;
  const speeds = cornerSpeeds(pts, car, (x, y) => w.statics.bankAt(x, y));
  const p = pts[n - 3], q = pts[n - 2];
  const body = { x: p[0], y: p[1], angle: Math.atan2(q[1] - p[1], q[0] - p[0]), vx: 0, vy: 0, av: 0, alt: 0 };
  const t = newTracker(n - 3, 0), c = emptyControls();
  let time = 0, lap = 0, maxOff = 0, top = 0;
  while (time < 240 && t.lap < 2) {
    raceControls(body, car, c, pts, speeds, t.i, 0, 1, w.statics.bankAt(body.x, body.y));
    stepVehicle(body, car, c, DT, w.statics, true);
    time += DT;
    const [u, v] = toCircuit(site, body.x, body.y), done = track(t, line, u, v, time);
    if (done > 0 && t.lap === 2) lap = done;
    if (t.lap >= 1) { maxOff = Math.max(maxOff, t.off); top = Math.max(top, Math.hypot(body.vx, body.vy)); }
  }
  const avg = line.length / Math.max(lap, 1);
  check(lap > 0 && maxOff < 1 && avg > 18, `${line.name} in ${/^[AEIOU]/.test(car.name) ? 'an' : 'a'} ${car.name}: a flying lap of ${lapClock(lap * 1000)} (${(avg * 3.6).toFixed(0)} km/h on average, ${(top * 3.6).toFixed(0)} top), never off the track (${maxOff.toFixed(1)} m past its edge at most)`);
}

// A race in a room.
type Sent = { t: string; [k: string]: unknown };
const make = (id: string, name: string) => sanitizeCharacter({ id, universe: UNIVERSE.id, name, look: {}, created: 1, lastPlayed: 1, cash: 0, bank: 0, garage: [], felonies: {}, crimes: {}, deaths: 0, respect: {}, rules: {} })!;
const join = (id: string, name: string) => {
  const sent: Sent[] = [];
  const pl = room.join('x', { send: (s: string) => sent.push(JSON.parse(s)), close: () => {} }, make(id, name));
  if (typeof pl === 'string') throw new Error(pl);
  return { pl, sent };
};
const tick = (n: number) => { for (let i = 0; i < n; i++) room.tick(); };
const lastRace = (j: { sent: Sent[] }) => [...j.sent].reverse().find((m) => m.t === 'race') as { race: import('../src/shared/race').RaceView | null; board: Record<string, [string, number][]> } | undefined;
const a = join('raceA', 'Ada Quill'), b = join('raceB', 'Bo Fenn');
const svc = w.city.services.find((s) => SERVICES[s.spec].circuit)!, at = svc.counter ?? svc;
const pa = w.peds.get(a.pl.pid)!, pb = w.peds.get(b.pl.pid)!;
pa.body.x = at.x; pa.body.y = at.y; pb.body.x = at.x + 1; pb.body.y = at.y;
tick(2);
room.onMessage(b.pl, { t: 'buy', kind: 'race', id: 'join', place: svc.id });
check(b.sent.some((m) => m.t === 'msg' && /no race/i.test(String(m.text))), 'nothing to enter before a race is started');
room.onMessage(a.pl, { t: 'buy', kind: 'race', id: 'start:0:3:8:stock', place: svc.id });
tick(20);
check(b.sent.some((m) => m.t === 'msg' && /starting a 3-lap race on the Saltmarsh Oval/.test(String(m.text))), 'a race started at the counter is announced to the room');
room.onMessage(b.pl, { t: 'buy', kind: 'race', id: 'join', place: svc.id });
tick(20);
check(lastRace(a)?.race?.phase === 'open' && lastRace(a)!.race!.cars.length === 2, 'the second player enters at the counter: two on the entry list');
tick(Math.ceil(racing.open / DT));
const grid = lastRace(a)?.race;
const va = w.vehicles.get(pa.vehicle), vb = w.vehicles.get(pb.vehicle);
check(grid?.raceClass?.id === 'stock' && lastRace(b)?.race?.raceClass?.maxRating === 240, 'both players receive the Stock grid and its rating limit');
check(grid?.phase === 'grid' && grid.cars.length === 8 && !!va && !!vb && pa.seat === 0 && pb.seat === 0, `a minute on, a full field of eight on the grid, both players at the wheel of one (${grid?.phase}, ${grid?.cars.length})`);
const near = (v?: { body: { x: number; y: number } }) => !!v && Math.hypot(...(toCircuit(site, v.body.x, v.body.y).map((x, i) => x - oval.pts[0][i]) as [number, number])) < 60;
check(near(va) && near(vb), 'the players lined up in the back row, behind the start/finish line');
// Ada drives her car around the inside lane (as if at the wheel, a little slower than the field, so
// it passes her on the outside); Bo sits on the grid, in the way, and the six computer drivers have
// to get past him and each other.
const line = worldLine(site, oval).map(([x, y], k, all) => {
  const [nx, ny] = all[(k + 1) % all.length], dx = nx - x, dy = ny - y, l = Math.hypot(dx, dy) || 1;
  const side = -dy * (site.cx - x) + dx * (site.cy - y) > 0 ? 1 : -1; // toward the infield
  return [x - (dy / l) * 6 * side, y + (dx / l) * 6 * side] as [number, number];
});
let along = line.length - 3;
tick(Math.ceil(6 / DT));
check(lastRace(a)?.race?.phase === 'racing', 'the countdown, then the green');
let ended = false, guard = 0;
while (!ended && guard++ < Math.ceil(600 / DT)) {
  const v = w.vehicles.get(pa.vehicle)!;
  along += (38 * DT) / 4;
  const k = Math.floor(along) % line.length, p = line[k], q = line[(k + 1) % line.length], f = along - Math.floor(along);
  v.body.x = p[0] + (q[0] - p[0]) * f; v.body.y = p[1] + (q[1] - p[1]) * f;
  v.body.angle = Math.atan2(q[1] - p[1], q[0] - p[0]); v.body.vx = Math.cos(v.body.angle) * 38; v.body.vy = Math.sin(v.body.angle) * 38;
  room.tick();
  ended = lastRace(a)?.race?.phase === 'done';
}
const res = lastRace(a)!.race!;
const ada = res.cars.find((c) => c.pid === a.pl.id)!, npcs = res.cars.filter((c) => !c.pid);
check(ended && ada.done > 0 && ada.lap === 3, `the race run: Ada home in ${lapClock(ada.done)} (${ada.lap} laps), P${res.cars.indexOf(ada) + 1}`);
check(npcs.every((c) => c.done >= 0 && c.best > 35000 && c.best < 90000), `the computer drivers finish or are still running at the flag, laps between 35 and 90 s (${npcs.map((c) => `${c.name} ${lapClock(c.best)}${c.done > 0 ? '' : c.done < 0 ? ` out on lap ${c.lap + 1}` : ' running'}`).join(', ')})`);
const bo = res.cars.find((c) => c.pid === b.pl.id)!;
check(bo.done <= 0 && res.cars.indexOf(bo) > res.cars.indexOf(ada), `Bo, who never left the grid, has no time and is behind Ada (P${res.cars.indexOf(bo) + 1}, ${bo.done < 0 ? 'out' : 'still on the grid'})`);
const place = res.cars.indexOf(ada), prize = Math.round(racing.prize * 3 * (racing.purse[place] ?? 0));
const paid = a.sent.filter((m) => m.t === 'msg' && /prize money/.test(String(m.text))).map((m) => String(m.text));
check(prize > 0 ? paid.length === 1 && paid[0] === `P${place + 1}: $${prize.toLocaleString('en-US')} prize money.` : !paid.length, `P${place + 1} pays $${prize} (${paid.join(' ') || 'nothing'})`);
check(a.sent.some((m) => m.t === 'msg' && /Saltmarsh Oval, 3 laps: 1\./.test(String(m.text))), 'the result told to the room');
const board = lastRace(a)!.board['Saltmarsh Oval'] ?? [];
check(board.some(([n, ms]) => n === 'Ada Quill' && ms === ada.best), `Ada's best lap on the board (${board.map(([n, ms]) => `${n} ${lapClock(ms)}`).join(', ')})`);
tick(Math.ceil(14 / DT));
check(!!va && !!vb && !w.vehicles.has(va.id) && !w.vehicles.has(vb.id) && !w.registry.find(va.vin) && !w.registry.find(vb.vin),
  'both player loaners are gone before the room save');
const names = new Set(npcs.map((c) => c.name));
const left = [...w.peds.values()].filter((p) => !p.player && names.has(p.npcName ?? '')).length;
const cars = [...w.vehicles.values()].filter((v) => v.scripted && ![...w.peds.values()].some((p) => p.player && p.vehicle === v.id)).length;
check(npcs.length === 6 && left === 0 && cars === 0, `the computer drivers and their cars are cleared away after (${npcs.length} drove; ${left} drivers, ${cars} scripted cars left)`);
room.persist();
const again = new Room('RACE', RULES.citySeed);
again.stop();
check((again.races.saved()['Saltmarsh Oval'] ?? []).some(([n]) => n === 'Ada Quill'), 'the board is kept with the room\'s save');

rmSync(DATA, { recursive: true, force: true });
console.log(failures ? `${failures} FAILED` : 'all ok');
process.exit(failures ? 1 : 0);
