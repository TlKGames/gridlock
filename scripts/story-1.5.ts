// Headless play-through of 1.5 "Gravity" (content/story/act1/1.5.json) on a real room: the marker
// once 1.4's passed, Benny in your passenger seat, the pistol, the Swiftbox truck out on the
// industrial roads with Dwayne at the wheel, following it, a shot tire (Benny's line), four in the
// back doors and they swing open, the parcels tumbling out as it goes (Dwayne drives on), the driver
// noticing and radioing it in (a star), picking them all up, losing the police, carrying them into
// Benny's front room, paid on top for each; then losing the truck fails it.
// `npx tsx scripts/story-1.5.ts`
import { rmSync } from 'node:fs';
rmSync('data-smoke/story15', { recursive: true, force: true });
process.env.GRIDLOCK_DATA = 'data-smoke/story15';
const { Room } = await import('../src/server/room');
const { itemIndex, RULES, weaponIndex, zoneIndex } = await import('../src/shared/packs');
const { seatPed, unseatPed } = await import('../src/server/game/factory');
const { damageVehicle } = await import('../src/server/game/combat/damage');
const { gunsIn } = await import('../src/server/game/items/gearGuns');
const { clearHeat } = await import('../src/server/game/systems/wanted');
const { held } = await import('../src/server/game/story/verbs/truck');
type S2C = import('../src/shared/protocol').S2C;
type Point = { x: number; y: number };

let failures = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++; };

const got: S2C[] = [];
const { deterministic } = await import('../src/server/game/determinism');
deterministic();
const room = new Room('ST15', RULES.citySeed);
room.stop();
const pl = room.join('Driver', { send: (s: string) => got.push(JSON.parse(s)), close: () => {} });
if (typeof pl === 'string') throw new Error(pl);
room.stop();
const w = room.world, me = w.peds.get(pl.pid)!;
/** The most stars you've had (they wear off unseen). */
let peak = 0;
const tick = (n = 1) => { for (let i = 0; i < n; i++) { room.tick(); peak = Math.max(peak, pl.wanted); } };
const last = <T extends S2C['t']>(t: T) => [...got].reverse().find((m) => m.t === t) as Extract<S2C, { t: T }> | undefined;
const put = (p: Point) => { me.body.x = p.x; me.body.y = p.y; me.body.vx = me.body.vy = 0; };
const run = () => pl.storyRun;
const step = () => run()?.mission.steps[run()!.step];
const spot = (ref: string) => run()!.spots![ref];
const said = (who: string, bit: string) => got.some((m) => m.t === 'storyLines' && m.lines.some(([n, t]) => n === who && t.includes(bit)));
const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const parcel = itemIndex('parcel');

pl.met.add('story:1.1'); pl.met.add('story:1.2'); pl.met.add('story:1.3'); pl.met.add('story:1.4');
tick(20);
const m15 = (last('story')?.markers ?? []).find((m) => m[0] === '1.5');
check(!!m15 && m15[2] === 'Benny', '1.5\'s marker shows once 1.4 is passed (from Benny)');
check(got.some((m) => m.t === 'text' && m.from === 'Benny' && m.body.includes('i got a car')), 'Benny texts: he\'s got a car');
put({ x: m15![4] + 40, y: m15![5] }); tick(2); put({ x: m15![4], y: m15![5] }); tick(3);
check(run()?.mission.id === '1.5', '1.5 starts');

const car = w.vehicles.get(run()!.vehicles.get('car')!)!;
seatPed(w, me, car, 0); tick(3);
const benny = w.peds.get(run()!.actors.get('benny')!)!;
check(benny.vehicle === car.id && benny.seat === 1, 'Benny gets in your passenger seat');
const scene = last('storyPlay');
check(!!scene?.scene, 'the scene in the car');
room.onMessage(pl, { t: 'storyAck', id: scene!.id }); tick(3);
check(gunsIn(pl.gear).some((t) => t.h.w === weaponIndex('pistol')), 'a pistol out of the Swiftbox tote');

// The truck: out on the industrial roads, Dwayne driving it round.
const truck = w.vehicles.get(run()!.vehicles.get('truck')!)!;
const dwayne = w.peds.get(run()!.actors.get('dwayne')!)!;
check(truck.spec.id === 'swiftbox_truck' && dwayne.vehicle === truck.id && dwayne.seat === 0, 'a Swiftbox truck, Dwayne at the wheel');
check(w.map.zoneAt(truck.body.x, truck.body.y) === zoneIndex('industrial') && far(truck.body, car.body) >= 200, `on the industrial roads, ${Math.round(far(truck.body, car.body))} m off`);
check(step()?.do === 'tail' && run()!.objective.startsWith('Find the Swiftbox truck'), `"${run()!.objective}"`);

/** Keeps your car `back` m behind the truck, going its way. */
function follow(back = 16): void {
  const c = Math.cos(truck.body.angle), s = Math.sin(truck.body.angle);
  Object.assign(car.body, { x: truck.body.x - c * back, y: truck.body.y - s * back, angle: truck.body.angle, vx: truck.body.vx, vy: truck.body.vy });
}
// A route can double back. Count travel between distinct checkpoints and
// reject a single jump or repeated jitter at the starting position.
let previous = { x: truck.body.x, y: truck.body.y }, travelled = 0;
const checkpoints = [previous];
for (let k = 0; k < 40 * 30 && step()?.do === 'tail'; k++) {
  follow(); tick();
  const distance = far(truck.body, previous);
  if (distance > 3) throw new Error('truck jumped during the follow');
  travelled += distance;
  previous = { x: truck.body.x, y: truck.body.y };
  if (checkpoints.every(point => far(previous, point) >= 15)) checkpoints.push(previous);
}
check(travelled > 60 && checkpoints.length >= 4, `the truck drives its loop (${Math.round(travelled)} m, ${checkpoints.length} checkpoints)`);
check(step()?.do !== 'tail' && said('Benny', 'Like you\'re going the same way'), 'followed it long enough');
for (let k = 0; k < 10 * 30 && step()?.do !== 'doors'; k++) { follow(); tick(); }
check(said('Benny', 'The back doors'), 'Benny: now, the back doors');

// A tire goes: Benny's not happy. Then four in the doors.
truck.parts.tyres[1] = 0; follow(); tick(2);
check(said('Benny', 'Not the tires!'), 'a tire shot: "Not the tires! The doors!"');
truck.parts.tyres[1] = 1;
// Benny leans out and shoots at the doors too, while you're close behind.
for (let k = 0; k < 8 * 30 && !truck.doorHits; k++) { follow(); tick(); }
check(!!truck.doorHits && !truck.doorsOpen && benny.vehicle === car.id, `Benny shoots the doors too (${truck.doorHits ?? 0} in)`);
// Dropped back out of his range, it's yours: three in, still shut; the fourth opens them.
truck.doorHits = 0;
const behind = () => ({ x: truck.body.x - Math.cos(truck.body.angle) * 12, y: truck.body.y - Math.sin(truck.body.angle) * 12 });
for (let k = 0; k < 3; k++) damageVehicle(w, truck, 13, me.id, behind(), true);
follow(50); tick(2);
check(!truck.doorsOpen && step()?.do === 'doors', 'three in the doors: still shut');
damageVehicle(w, truck, 13, me.id, behind(), true);
follow(); tick(2);
check(!!truck.doorsOpen && said('Benny', 'Gravity, pal'), 'the fourth: they swing open');
// It drives on, spilling them behind it.
for (let k = 0; k < 20 * 30 && truck.cargoLeft; k++) { follow(28); tick(); }
const spilled = truck.spilled ?? [];
check(spilled.length === 8 && spilled.every((id) => w.pickups.get(id)?.weapon === parcel), `all ${spilled.length} parcels tumble out on the road`);
check(dwayne.vehicle === truck.id && !!truck.serviceGoal && Math.hypot(truck.body.vx, truck.body.vy) > 2, 'Dwayne drives on, none the wiser');

// Picking them up (on foot), quick as you like: Dwayne still notices and radios it in.
unseatPed(w, me, true); tick(2);
for (const id of spilled) { const pk = w.pickups.get(id); if (pk) { put(pk); tick(2); } }
tick(3);
check(held(run()!, parcel) === 8, `all eight picked up (${held(run()!, parcel)})`);
check(step()?.do === 'escape' && !run()!.vars.noticed, `"${run()!.objective}": not before Dwayne's noticed`);
for (let k = 0; k < 15 * 30 && !run()?.vars.noticed; k++) tick();
check(!!run()?.vars.noticed && peak === 1 && said('Dwayne', 'doors are open') && said('Benny', 'One star\'s a Tuesday'), `Dwayne radios it in: ${peak} star`);
check(got.some((m) => m.t === 'text' && m.from === 'Swiftbox' && m.body.includes('Fleet Incident')), 'Swiftbox texts about the "fleet incident"');

// Lost them; Benny's place.
clearHeat(pl); tick(3);
check(step()?.do === 'go' && said('Benny', 'Lost \'em'), `police lost: "${run()!.objective}"`);
seatPed(w, me, car, 0);
Object.assign(car.body, { ...spot('kerb:benny'), vx: 0, vy: 0 }); tick(3);
unseatPed(w, me, true); tick(3);
check(step()?.do === 'handin' && said('Benny', 'I\'ll get the door'), 'at Benny\'s');
put(spot('inside:benny')); tick(3);
check(held(run()!, parcel) === 0 && run()!.vars.handed === 8 && said('Benny', 'Doors are insured'), 'eight parcels carried in');
const cash = pl.cash;
for (let k = 0; k < 15 * 30 && run(); k++) tick();
check(!run() && pl.met.has('story:1.5') && pl.cash === cash + 150 + 8 * 40, `1.5 passed, paid $${pl.cash - cash} (150 + 8 × $40)`);

// ── Lost: caught up, then let it get away. ──
pl.met.delete('story:1.5');
const tailStep = (await import('../content/story/act1/1.5.json')).default.steps.findIndex((s: { do: string }) => s.do === 'tail');
room.story.devStart(pl, '1.5', tailStep);
tick(3);
const t2 = w.vehicles.get(run()!.vehicles.get('truck')!)!, c2 = w.vehicles.get(me.vehicle)!;
Object.assign(c2.body, { x: t2.body.x - 15, y: t2.body.y, vx: 0, vy: 0 }); tick(3);
Object.assign(c2.body, { x: t2.body.x + 400, y: t2.body.y, vx: 0, vy: 0 }); tick(3);
check(!run() && got.some((m) => m.t === 'msg' && m.text === 'You lost the truck.'), 'too far behind: "You lost the truck."');

console.log(failures ? `${failures} failed` : 'all ok');
process.exit(failures ? 1 : 0);
