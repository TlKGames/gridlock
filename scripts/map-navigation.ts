// Bayhaven map boundaries, overlapping players, and the separate server waypoint contract.
import assert from 'node:assert/strict';
import type { PlayerInfo } from '../src/shared/protocol';
import type { Pin } from '../src/client/hud/mapClusters';

process.env.GRIDLOCK_DATA = 'data-smoke/map-navigation';
const { Room } = await import('../src/server/room');
const { playerList } = await import('../src/server/game/systems/snapshot');
const { MAP_W, MAP_H } = await import('../src/shared/world/cityTypes');
const { Waypoint, JobRoute } = await import('../src/client/game/waypoint');
const { BigMap } = await import('../src/client/hud/bigMap');
const { drawMapPlayers, playerAt } = await import('../src/client/hud/mapPlayers');

const room = new Room('MAPS', 1337);
const rider = room.join('Ana', { send() {}, close() {} });
room.stop();
if (typeof rider === 'string') throw new Error(rider);
const wp = new Waypoint(room.world.city), job = new JobRoute(room.world.city);
const from = { x: 900, y: 781 }, water = { x: 20, y: 20 };
job.update({ x: 400, y: 550 }, from);
const jobPath = job.route;
assert(jobPath.length > 1);
const send = (at: unknown) => {
  room.onMessage(rider, { t: 'waypoint', at } as never);
  return playerList(room.world).find(p => p.id === rider.id)!.wp;
};
for (const x of [0, MAP_W / 2, MAP_W]) for (const y of [0, MAP_H / 2, MAP_H]) {
  assert(wp.set({ x, y }, from));
  assert.deepEqual(send([x, y]), [x, y]);
}
assert(wp.set(water, from));
assert(wp.route.length > 1);
assert.deepEqual(send([20.1, 19.9]), [20, 20]);
const path = wp.route;
const who = { id: 2, name: 'Bo' };
for (const [x, y] of [[-1, 150], [MAP_W + 1, 100], [200, -1], [200, MAP_H + 1], [NaN, 1], [2, Infinity]]) {
  assert(!wp.set({ x, y }, from));
  assert(!wp.follow(who, { x, y }, from));
  assert.equal(wp.route, path);
  assert.equal(wp.point, water);
  assert.deepEqual(send([x, y]), [20, 20]);
}
for (const bad of [undefined, {}, [], [0], [1, 2, 3], ['1', 2], [null, 1]]) assert.deepEqual(send(bad), [20, 20]);
assert(!send(null));
assert(wp.follow(who, water, from));
assert(!wp.set({ x: -1, y: 0 }, from));
assert.equal(wp.track({ x: -1, y: 500 }), null);
assert.equal(wp.point, water);
assert.deepEqual(wp.following, who);
wp.track(from);
wp.update(from);
assert.equal(wp.point, from);
assert(wp.set(null, from));
assert.equal(wp.following, null);
assert.equal(job.route, jobPath);
console.log('Map bounds, water, independent routes, follow, and server packets passed');

// Use the controller's public commands without constructing a DOM or baking the map.
const map: InstanceType<typeof BigMap> = Object.assign(Object.create(BigMap.prototype), {
  root: {}, canvas: { clientWidth: 1201, clientHeight: 675 }, zoom: 0.9,
  legend: { blur() {} }, onWaypoint: (p: typeof from | null) => wp.set(p, from),
});
for (const horizontal of ['left', 'right']) for (const vertical of ['up', 'down']) {
  map.open(200, 150);
  for (let i = 0; i < 30; i++) { map.nav(horizontal); map.nav(vertical); }
  map.nav('zoomIn');
  map.nav('zoomOut');
  map.nav('ok');
  assert.deepEqual(wp.point, { x: horizontal === 'left' ? 0 : MAP_W, y: vertical === 'up' ? 0 : MAP_H });
  map.close();
  map.open(from.x, from.y);
  map.nav('ok');
  assert.deepEqual(wp.point, from);
}
console.log('Controller corners, zoom and recenter passed');

// Measure label anchors without a DOM. Simulate players 2 m apart horizontally, 1.2 m vertically.
for (const z of [0.3, 0.9, 2.5, 3]) for (const x of [7, 400, 793]) for (const y of [7, 240, 473]) {
  const pins: Pin[] = [], labels: string[] = [], rows: number[] = [];
  const ctx = {
    canvas: { clientWidth: 800, clientHeight: 480 },
    measureText: (s: string) => ({ width: s.length * 8 }),
    save() {}, restore() {}, beginPath() {}, arc() {}, stroke() {}, fill() {}, fillRect() {}, strokeText() {},
    translate(cx: number, cy: number) {
      assert(cy >= 11 && cy <= 469);
      assert(rows.every(other => Math.abs(other - cy) >= 22));
      rows.push(cy);
      const half = 4 + 4 * ['Cam · Down', 'Bo', 'Ana'][labels.length].length;
      assert(cx >= 204 + half && cx <= 800 - half);
    },
    fillText(s: string) { labels.push(s); },
  } as unknown as CanvasRenderingContext2D;
  const players = ['Ana', 'Bo', 'Cam'].map((name, i) => ({
    id: i + 1, name, down: i === 2, x: x + i * 2 * z, y: y + i * 1.2 * z,
  })) as unknown as PlayerInfo[];
  drawMapPlayers(ctx, players, 0, [{ point: water, route: [], color: '#fff', follow: 2 }],
    (px, py) => [px, py], pins, { offsetTop: 12, offsetHeight: 456, offsetLeft: 12, offsetWidth: 188 } as HTMLElement, [400, 240]);
  assert.deepEqual(labels, ['Cam · Down', 'Bo', 'Ana'], JSON.stringify({ x, y, z, labels, rows }));
  assert.equal(pins.length, 3);
  assert.equal(playerAt(players, 0, () => [x, y], x, y, 2)?.id, 3);
  assert.equal(playerAt(players.slice(0, 2), 0, () => [x, y], x, y, 2)?.id, 2);
  assert.equal(playerAt(players, 0, (px, py) => [px, py], x, y, 2)?.id, 1);
}
console.log('Clustered player names passed at 36 positions and zoom combinations');
