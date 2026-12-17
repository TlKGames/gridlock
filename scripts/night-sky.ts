import assert from 'node:assert/strict';
import { calendarFor } from '../src/shared/calendar';
import { LUNATION, moonFill, moonVisibility, nightSky, type Direction } from '../src/shared/nightSky';
import { RULES, UNIVERSE } from '../src/shared/packs';
import { Room } from '../src/server/room';
import { buildSnapshot } from '../src/server/game/systems/snapshot';

const lat = UNIVERSE.sky.latitude;
const distance = (a: Direction, b: Direction) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
for (const days of [0, 1, 7, 31]) {
  const cal = calendarFor(days);
  const sample = (d: number) => nightSky(Math.floor(d), (d - Math.floor(d)) * 1440, lat, cal);
  const start = sample(0), end = sample(LUNATION);
  assert(Math.abs(start.moon.phase - end.moon.phase) < 1e-10);
  const seen = new Set<string>();
  let min = 1, max = 0, peak = 0;
  for (let i = 0; i <= 24 * 31; i++) {
    const sky = sample(i / 24), { moon, planets, sun } = sky;
    for (const d of [moon.direction, sun, ...planets.map(p => p.direction)]) {
      assert(Math.abs(Math.hypot(d.x, d.y, d.z) - 1) < 1e-10);
    }
    assert.equal(planets.length, 5);
    for (const p of planets) if (p.direction.y > 0.1 && sun.y < -0.1) seen.add(p.name);
    min = Math.min(min, moon.illuminated);
    max = Math.max(max, moon.illuminated);
    const light = moonFill(sky, 1, 0);
    peak = Math.max(peak, light);
    assert(light >= 0 && light <= 0.12);
    assert.equal(moonFill(sky, 0, 0), 0);
    assert.equal(moonFill(sky, 1, 1), 0);
    if (moon.direction.y < 0) assert.equal(moonVisibility(sky, 0), 0);
    assert(moonFill(sky, 1, 0.7) <= light);
  }
  assert(min < 0.004 && max > 0.996 && peak > 0.04);
  assert(seen.size >= 3);
  for (const boundary of [0, 1, 12, 84, 92, 365, 366]) {
    const a = sample(boundary - 1e-7), b = sample(boundary);
    assert(distance(a.moon.direction, b.moon.direction) < 0.00001);
    a.planets.forEach((p, j) => assert(distance(p.direction, b.planets[j].direction) < 0.00001));
  }
  assert(distance(start.moon.direction, nightSky(0, 0, -lat, cal).moon.direction) > 0.1);
  console.log('PASS month length', days, 'phase range', min.toFixed(4), max.toFixed(4), 'peak fill', peak.toFixed(4), [...seen]);
}

function client(room: Room, name: string) {
  let days: number | undefined;
  const pl = room.join(name, { send(data) {
    const m = JSON.parse(data);
    if (m.t === 'welcome') days = m.dpm;
  }, close() {} });
  room.stop();
  if (typeof pl === 'string') throw Error(pl);
  assert.equal(days, 7);
  const calendar = calendarFor(days);
  return () => {
    const snap = buildSnapshot(room.world, pl);
    assert(snap.t === 's' && snap.cd !== undefined);
    return nightSky(snap.cd, snap.gt, lat, calendar);
  };
}
const room = new Room('SKY51', RULES.citySeed, undefined, 12, 7);
room.stop();
const a = client(room, 'North'), b = client(room, 'South');
for (let i = 0; i <= 31 * 4; i++) {
  room.world.gameDay = Math.floor(i / 4);
  room.world.gameMinutes = (i % 4) * 360 + 11.2;
  assert.deepEqual(a(), b());
}
const before = a();
await room.persist();
const restored = new Room('SKY51', RULES.citySeed, undefined, 1, 0, true);
restored.stop();
assert.deepEqual(client(restored, 'Return')(), before);
console.log('PASS two room clients across 31 days, shifted calendar, save and restart');
