import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Room } from '../src/server/room';
import { deterministic } from '../src/server/game/determinism';
import { Rng } from '../src/shared/rng';
import { observers, checkSpace } from './junction-fixture';

const dir = mkdtempSync(join(tmpdir(), 'gridlock-exit-'));
process.env.GRIDLOCK_DATA = dir;

// The compact passes on the west arm while its old route still targets the south line.
// Follow the actual eastbound queue too, since later spawn IDs change as traffic clears.
function exitReplay() {
  deterministic();
  const random = new Rng(1338);
  Math.random = () => random.next();
  const run = new Room('TRAF', 1338);
  run.stop();
  observers(run);
  const w = run.world, node = w.city.nodes[252];
  const waiting = new Map<number, number>(), passed = new Set<number>();
  let sawPass = false;
  w.traceStep = (subject, phase) => {
    if (subject !== 'room' || phase !== 'Entity collisions' || w.time < 20) return;
    for (const v of w.vehicles.values()) {
      if (passed.has(v.id)) continue;
      const b = v.body, d = w.peds.get(v.seats[0])?.ai?.drive;
      const westbound = v.id === 732;
      if (!waiting.has(v.id)) {
        if (w.time > 85 || (!westbound && !(b.x > node.x - 32 && b.x < node.x - 6 &&
          b.y > node.y && b.y < node.y + 4 && Math.cos(b.angle) > 0.9 && d?.pts[0]?.stop === node.id))) continue;
        waiting.set(v.id, w.time);
      }
      checkSpace(w, v);
      if (westbound && d?.why === 'head-on standoff' && d.pts[0]?.stop === node.id) sawPass = true;
      if (westbound ? b.x < node.x - 28 : b.x > node.x + 12 || Math.abs(b.y - node.y) > 12) {
        assert(d && v.seats[0] && !v.towedBy);
        if (westbound) assert.equal(d.pts[0]?.stop, 251);
        console.log('Exit replay cleared', v.id, v.spec.id, w.time.toFixed(2), 's');
        waiting.delete(v.id);
        passed.add(v.id);
      }
    }
  };
  for (let k = 0; k < 105 * 30; k++) run.tick();
  w.traceStep = undefined;
  assert(sawPass);
  for (const id of [732, 760, 764, 674]) assert(passed.has(id), 'missing exit ' + id);
  assert.deepEqual([...waiting.keys()], []);
}

try { exitReplay(); } finally { rmSync(dir, { recursive: true, force: true }); }
