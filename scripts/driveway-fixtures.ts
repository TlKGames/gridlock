// Bayhaven driveway mouths, fixture indices and two-way clearance at the two seed 42 conflicts.
import assert from 'node:assert/strict';
import { STREET_PROPS, VEHICLES, vehicleIndex } from '../src/shared/packs';
import { newBody, emptyControls, stepVehicle } from '../src/shared/sim/physics';
import { Breakables } from '../src/shared/world/breakables';
import { CityMap, generateCity } from '../src/shared/world/city';
import { StaticWorld } from '../src/shared/world/collision';
import { touchesApron } from '../src/shared/world/curbFurniture';
import { openings, type Apron } from '../src/shared/world/driveway';
import { streetLift } from '../src/shared/world/pavement';

const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-6);
const sample = { x: 0, y: 0, fx: 1, fy: 0, left: -4, right: 4, span: 3, flare: 1.5 };
assert.ok(touchesApron(sample, 2, 5.3, 0.28), 'the edge of the base reaches the sloping flare');
assert.ok(!touchesApron(sample, 2, 5.4, 0.28));
assert.ok(!touchesApron(sample, -1, 0, 0.3), 'the opening ends at the lot');

function cross(world: StaticWorld, furniture: Breakables, a: Apron, offset: number, dir: number, id: string) {
  const spec = VEHICLES[vehicleIndex(id)], ctl = emptyControls();
  const start = dir > 0 ? -5 : 8, fx = a.fx * dir, fy = a.fy * dir;
  const b = newBody(a.x + start * a.fx - offset * a.fy, a.y + start * a.fy + offset * a.fx, Math.atan2(fy, fx));
  b.vx = fx * 2; b.vy = fy * 2;
  const hit = (i: number) => assert.fail(`${id} contacted fixture ${i} at offset ${offset}, direction ${dir}`);
  for (let i = 0; i < 200; i++) {
    ctl.throttle = Math.max(0, (2 - Math.hypot(b.vx, b.vy)) * 0.8);
    stepVehicle(b, spec, ctl, 1 / 30, world, true);
    furniture.meet(b, spec.length / 2, spec.width / 2, () => true, hit, true, hit);
  }
  const end = (b.x - a.x) * a.fx + (b.y - a.y) * a.fy;
  assert.ok((end - start) * dir > 10, `${id} must cross the opening`);
}

for (const [seed, count, signals] of [[42, 5109, 720], [99, 4998, 710], [1337, 4955, 735]]) {
  const city = generateCity(seed), map = new CityMap(city), gates = openings(map);
  const props = new Breakables(city);
  assert.equal(props.list.length, count);
  assert.equal(props.signals.length, signals);
  for (const [i, p] of props.list.entries()) {
    const id = STREET_PROPS[p.kind].id;
    if (id !== 'hydrant' && id !== 'signal') continue;
    const radius = id === 'signal' ? 0.28 : 0.30;
    assert.ok(!gates.some(a => touchesApron(a, p.x, p.y, radius)), `${seed} fixture ${i} overlaps an opening`);
    if (p.signal === undefined) continue;
    const s = props.signals[p.signal];
    close(p.x, s.x); close(p.y, s.y); close(p.reach!, s.reach);
    close(s.x + p.ox * s.lanes[0], s.head.x);
    close(s.y + p.oy * s.lanes[0], s.head.y);
  }
  console.log('PASS', seed, count, 'fixtures,', gates.length, 'openings and', signals, 'mast alignments');
  if (seed !== 42) continue;
  const world = new StaticWorld(city);
  for (const [index, x, y, offsets] of [[2260, 621.45, 216.81, [-2.2, 0, 2.2]],
    [3381, 1415.08, 1025.72, [-9, 0, 7.67, 9]]] as const) {
    const p = props.list[index];
    assert.equal(STREET_PROPS[p.kind].id, index === 2260 ? 'signal' : 'hydrant');
    const gate = gates.find(a => touchesApron(a, x, y, 0))!;
    assert.ok(gate);
    assert.equal(map.blockAt(p.x, p.y), map.blockAt(x, y));
    close(streetLift(map, p.x, p.y), 0);
    assert.ok(city.trees.every(t => Math.hypot(t.x - p.x, t.y - p.y) > t.r + 0.3));
    const ids: number[] = [];
    props.near(p.x, p.y, 0.3, i => ids.push(i));
    assert.ok(ids.includes(index));
    for (const offset of offsets) for (const dir of [-1, 1]) for (const id of ['bus', 'firetruck', 'wrecker']) {
      cross(world, props, gate, offset, dir, id);
    }
  }
  assert.equal(props.list[2260].signal, 63);
  const s = props.signals[63];
  assert.deepEqual([s.node.id, s.axis], [39, 'h']);
  close(s.rx, 0); close(s.ry, 1);
  close(s.head.x, 621.451855598); close(s.head.y, 212.111167897);
  console.log('PASS 42 wide vehicle crossings and original seed 42 lane head');
}
