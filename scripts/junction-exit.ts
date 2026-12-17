import { approach, arm, advance, trace, fixture } from './junction-fixture';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { removeVehicle } from '../src/server/game/factory';

const dir = mkdtempSync(join(tmpdir(), 'gridlock-exit-'));
process.env.GRIDLOCK_DATA = dir;

// The compact passes on the west arm while its old route still targets the south line.
// Follow the actual eastbound queue too, since later spawn IDs change as traffic clears.
function exitReplay() {
  const w = fixture(1338, 105, 'west'), n = w.map.nearestNode(688, 892);
  const south = arm(w, n, 'south'), west = arm(w, n, 'west'), east = arm(w, n, 'east');
  const compact = approach(w, 'compact', south, west, 3);
  // The driver has drifted into the oncoming lane with the old stop still queued.
  const out = west.exit;
  compact.d.pts.push({ x: out.sx, y: out.sy }, { x: out.ex, y: out.ey, axis: 'h', stop: out.to.id });
  compact.d.seg = west.road.id; compact.d.dir = -1;
  Object.assign(compact.car.body, { x: n.x - 3, y: west.entry.ey, angle: Math.PI });
  const line = ['sedan', 'wagon', 'hatchback'].map((model, i) => approach(w, model, west, east, 1 + 9 * i));
  const waiting = [compact, ...line], passed = new Set<number>();
  let sawPass = false;
  for (let i = 0; i < 105 * 30 && waiting.length; i++) {
    advance(w, waiting);
    if (i === 0) {
      assert.equal(compact.d.why, 'head-on standoff');
      assert.equal(line[0].d.why, 'head-on standoff');
      assert.equal(compact.d.pts[0].stop, n.id);
      assert(Math.cos(compact.car.body.angle) < -0.99);
    }
    if (i % 60 === 0) for (const a of waiting) trace(w, a.car, a === compact ? line[0].car : compact.car);
    for (const a of [...waiting]) {
      const b = a.car.body;
      if (a === compact && a.d.why === 'head-on standoff' && a.d.pts[0]?.stop === n.id) sawPass = true;
      if (a === compact ? b.x < n.x - 28 : b.x > n.x + 12) {
        assert.equal(a.d.pts[0]?.stop, a === compact ? out.to.id : east.exit.to.id);
        passed.add(a.car.id);
        waiting.splice(waiting.indexOf(a), 1);
        removeVehicle(w, a.car);
      }
    }
  }
  assert(sawPass);
  for (const a of [compact, ...line]) assert(passed.has(a.car.id), 'missing exit ' + a.car.spec.id);
  assert.deepEqual(waiting, []);
}

try { exitReplay(); } finally { rmSync(dir, { recursive: true, force: true }); }
