// Bayhaven 1337: two westbound cars dodge oncoming traffic through junction 123.
// Neither may double back into the road crew approaching behind them.
import { arm, approach, checkSpace, trace, dt, fixture } from './junction-fixture';
import assert from 'node:assert/strict';
import { cruise } from '../src/server/game/ai/driving';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crewSpec } from '../src/server/game/systems/roadCrew';
import { kerbPose } from '../src/server/game/systems/deliveryRounds';
import { updateAi } from '../src/server/game/ai/brain';
import { removeVehicle } from '../src/server/game/factory';
import { updateVehicles } from '../src/server/game/systems/movement';

const dir = mkdtempSync(join(tmpdir(), 'gridlock-sweeper-'));
process.env.GRIDLOCK_DATA = dir;
try {
  const w = fixture(1337, 80);
  const n = w.map.nearestNode(1478, 460);
  const east = arm(w, n, 'east'), west = arm(w, n, 'west');
  const station = w.city.services.find(p => crewSpec(p)?.sweeper === 'sweeper')!;
  const yard = kerbPose(w, station);
  const wagon = approach(w, 'wagon', east, west, 6, 9);
  const hatch = approach(w, 'hatchback', east, west, 16, 9);
  const crew = approach(w, 'sweeper', east, west, 30, 5);
  const oncoming = approach(w, 'sedan', west, east, 22, 13);
  // The wagon meets traffic on its first decision. The hatchback already
  // planned a straight crossing when the sedan drifted onto its line.
  w.rebuildHashes();
  assert.equal(wagon.d.pts.length, 1);
  for (const a of [hatch, crew, oncoming]) {
    cruise(w, a.car, a.ped, dt);
    assert.equal(a.d.pts[4].stop, a === oncoming ? east.exit.to.id : west.exit.to.id);
  }
  for (const a of [wagon, hatch, oncoming]) a.car.body.y = n.y;
  crew.car.serviceGoal = { x: west.exit.ex, y: west.exit.ey };
  crew.car.crawl = crewSpec(station)!.speed;
  crew.car.work = crew.car.publicService = true;
  const avoided = new Set<number>(), cleared = new Set<number>();
  const traffic = [wagon, hatch, crew, oncoming];
  function finished(a: typeof crew) {
    traffic.splice(traffic.indexOf(a), 1);
    removeVehicle(w, a.car);
    w.peds.delete(a.ped.id);
  }
  let returned = false;
  for (let i = 0; i < 80 * 30 && !returned; i++) {
    w.time += dt; w.rebuildHashes();
    updateAi(w, dt); updateVehicles(w, dt); w.rebuildHashes();
    if (i === 0) {
      for (const a of [wagon, hatch, oncoming]) assert.equal(a.d.why, 'head-on avoidance');
    }
    for (const a of [...traffic]) {
      const { car: v, ped } = a, b = v.body, d = ped.ai!.drive!;
      assert(w.vehicles.get(v.id) === v && v.seats[0] === ped.id && !v.towedBy);
      checkSpace(w, v);
      if (i % 60 === 0) trace(w, v, a === oncoming ? wagon.car : oncoming.car);
      if (a === oncoming) {
        if (b.x > n.x + 36) { finished(a); }
        continue;
      }
      if (!cleared.has(v.id)) {
        if (d.why === 'head-on avoidance') avoided.add(v.id);
        assert(b.vx < 0.5, 'turned back toward the queue ' + v.spec.id);
        if (b.x < 1430) {
          assert.equal(d.pts[0]?.stop, west.exit.to.id);
          cleared.add(v.id);
          if (a !== crew) { finished(a); continue; }
          assert(v.serviceGoal && !v.serviceGoal.returning);
          // End the shift only once clear. Use the real service driver and yard approach.
          delete d.serviceRoads;
          v.serviceGoal = { ...yard, returning: true };
        }
      }
      if (a === crew && v.serviceGoal?.returning && Math.hypot(b.x - yard.x, b.y - yard.y) < 15 && Math.hypot(b.vx, b.vy) < 1.6) returned = true;
    }
  }
  console.log({ avoided, cleared, returned });
  assert(avoided.has(wagon.car.id) && avoided.has(hatch.car.id));
  assert.equal(cleared.size, 3);
  assert(returned);
} finally { rmSync(dir, { recursive: true, force: true }); }
