// Headless check of riding in the back of a pickup (shared/sim/truckBed.ts): the cab fills first,
// then players who get in ride in the bed; nobody else ever takes a bed seat. Out there they're sent
// to everyone with the rest of the vehicle's people (systems/occupants.ts), shoot as a passenger,
// kneeling up over the bed's side (shared/sim/leanOut.ts), and are as open to shots and knocks as an
// open top's people. `npx tsx scripts/truck-bed.ts` (any universe: `npx tsx scripts/universe.ts redrock truck-bed`)
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const dir = mkdtempSync(join(tmpdir(), 'gridlock-bed-'));
process.env.GRIDLOCK_DATA = dir;
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
const { Room } = await import('../src/server/room');
const { PEDS, RULES, VEHICLES, WEAPONS } = await import('../src/shared/packs');
const { freeSeat, giveWeapon, seatPed, spawnPed, spawnVehicle, unseatPed } = await import('../src/server/game/factory');
const { tryFire } = await import('../src/server/game/combat/fire');
const { occupantRow } = await import('../src/server/game/systems/occupants');
const { firesFromSeat } = await import('../src/shared/sim/firingArc');
const { leansOut, seatHips } = await import('../src/shared/sim/leanOut');
const { bedSpot, cabSeats, exposed, seatCount } = await import('../src/shared/sim/truckBed');
const { BTN, FX } = await import('../src/shared/protocol');

let failures = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++; };

const type = VEHICLES.findIndex((s) => !!s.bed?.length);
if (type < 0) { console.log('no vehicle with a bed here: nothing to check'); process.exit(0); }
const spec = VEHICLES[type], cab = cabSeats(spec), beds = spec.bed!.length;
console.log(`a ${spec.id}: ${cab} in the cab, ${beds} in the bed`);

const room = new Room('BEDS', RULES.citySeed);
room.stop();
const w = room.world;
const players = Array.from({ length: RULES.maxPlayers }, (_, i) => {
  const pl = room.join(`P${i}`, { send: () => {}, close: () => {} });
  if (typeof pl === 'string') throw new Error(pl);
  return pl;
});
const ped = (i: number) => w.peds.get(players[i].pid)!;
const truck = spawnVehicle(w, type, ped(0).body.x + 6, ped(0).body.y, 0, -1, { owner: 'player:' + players[0].ownerKey });
check(truck.seats.length === seatCount(spec) && seatCount(spec) === cab + beds, `its seats: the cab's and the bed's (${truck.seats.length})`);

// Everyone else fills the cab and no more.
const arch = PEDS.findIndex((p) => !p.rover);
const npcs = Array.from({ length: cab + 1 }, () => spawnPed(w, arch, truck.body.x, truck.body.y, 0, false));
for (const p of npcs) { const s = freeSeat(truck, 1); if (s > 0) seatPed(w, p, truck, s); }
check(truck.seats.slice(cab).every((id) => !id) && freeSeat(truck, 1) < 0, 'with the cab full, no one else gets a seat (the bed is for players)');
for (const p of npcs) if (p.vehicle) unseatPed(w, p, false);

// Players get in by the action button: the first takes the wheel, then the cab, then the bed.
let seq = 1;
const enter = (i: number) => {
  const p = ped(i);
  p.body.x = truck.body.x - 1; p.body.y = truck.body.y + spec.width / 2 + 0.8; p.body.alt = 0;
  w.rebuildHashes();
  players[i].queue.push([seq++, 0, 0, 0, 0, 0, BTN.enter, -1]); room.tick(); players[i].queue.length = 0; room.tick();
  return truck.seats.indexOf(players[i].pid);
};
const seats = players.map((_, i) => enter(i));
const wantBed = Math.min(beds, players.length - cab);
check(seats[0] === 0 && seats.slice(1, cab).every((s, i) => s === i + 1), `the cab fills first (${seats.slice(0, cab).join(', ')})`);
check(seats.slice(cab, cab + wantBed).every((s) => s >= cab && !!bedSpot(spec, s)), `then the bed (${seats.slice(cab).join(', ')})`);
const rider = ped(cab), seat = seats[cab];

// Seen by everyone: their seat's in the vehicle's people row.
const row = occupantRow(w, truck);
check(row[1 + seat * 3] === rider.id, 'a rider in the bed is sent with the vehicle\'s people');
check(exposed(spec, seat) && !exposed(spec, 1), 'out in the bed, shots and knocks reach them (in the cab, the glass)');
const hips = seatHips(spec, seat), spot = bedSpot(spec, seat)!;
check(hips.x === spot.x && hips.y === spot.y && hips.z === spot.z, 'they sit where the bed puts them');

// Shooting from the bed: a passenger's guns, kneeling up over the side they aim at.
const long = WEAPONS.findIndex((s) => s.kind === 'hitscan' && s.hold === 'two' && !s.vehicleOnly);
const gun = long >= 0 ? long : WEAPONS.findIndex((s) => s.kind === 'hitscan' && s.driveBy);
check(leansOut(spec, seat) && firesFromSeat(WEAPONS[gun], seat, spec), `they shoot from the bed as a passenger does, a ${WEAPONS[gun].id} too`);
rider.weapons = []; rider.wi = giveWeapon(rider, gun, 0);
const shotFrom = (aim: number) => {
  w.fx.length = 0;
  const h = rider.weapons[rider.wi]; h.clip = 30;
  rider.fireCd = 0; rider.aim = truck.body.angle + aim; rider.trigger = true; rider.triggerPrev = false;
  tryFire(w, rider);
  rider.trigger = false;
  const e = w.fx.find((f) => f[0] === FX.Shot);
  if (!e) return null;
  const dx = e[1] - truck.body.x, dy = e[2] - truck.body.y, c = Math.cos(truck.body.angle), s = Math.sin(truck.body.angle);
  return { x: dx * c + dy * s, y: -dx * s + dy * c };
};
const half = spec.width / 2;
const right = shotFrom(Math.PI / 2), left = shotFrom(-Math.PI / 2), back = shotFrom(Math.PI);
check(!!right && right.y > half - 0.2, `aimed right, from over the bed's right side (${right?.y.toFixed(2)} m out, the side at ${half})`);
check(!!left && left.y < -half + 0.2, `aimed left, over the left side (${left?.y.toFixed(2)} m)`);
check(!!back && back.x < spot.x, `aimed back, from the bed toward the tailgate (${back?.x.toFixed(2)} m along)`);

console.log(failures ? `${failures} check(s) failed` : 'all truck-bed checks passed');
process.exit(failures ? 1 : 0);
