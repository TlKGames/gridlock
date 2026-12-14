// Bayhaven 1337: two westbound cars dodge oncoming traffic through junction 123.
// Neither may double back into the road crew approaching behind them.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Room } from '../src/server/room';
import { deterministic } from '../src/server/game/determinism';
import { Rng } from '../src/shared/rng';
import { observers, checkSpace } from './junction-fixture';

const dir = mkdtempSync(join(tmpdir(), 'gridlock-sweeper-'));
process.env.GRIDLOCK_DATA = dir;
try {
  deterministic();
  const rng = new Rng(1337);
  Math.random = () => rng.next();
  const room = new Room('TRAF', 1337);
  room.stop();
  observers(room);
  const w = room.world;
  const models = new Map([[562, 'wagon'], [630, 'hatchback'], [59, 'sweeper']]);
  const drivers = new Map<number, number>(), avoided = new Set<number>(), cleared = new Set<number>();
  let returned = false;
  w.traceStep = (subject, phase) => {
    if (subject !== 'room' || phase !== 'Entity collisions') return;
    for (const [id, model] of models) {
      const crew = id === 59;
      if (w.time < (crew ? 19 : 12) || (cleared.has(id) && (!crew || returned))) continue;
      const v = w.vehicles.get(id);
      assert(v && v.spec.id === model && v.seats[0] && !v.towedBy, 'missing driver or vehicle ' + id);
      if (!drivers.has(id)) drivers.set(id, v.seats[0]);
      assert.equal(v.seats[0], drivers.get(id));
      const d = w.peds.get(v.seats[0])!.ai!.drive!;
      if (!cleared.has(id)) {
        checkSpace(w, v);
        if (d.why === 'head-on avoidance') avoided.add(id);
        assert(v.body.vx < 0.5, 'turned back toward the queue ' + id);
        if (v.body.x < 1430) {
          assert.equal(d.pts[0]?.stop, 122);
          if (crew) assert(v.serviceGoal && !v.serviceGoal.returning);
          console.log('Cleared', model, w.time.toFixed(2), 's');
          cleared.add(id);
        }
      }
      const goal = v.serviceGoal;
      if (crew && goal?.returning && Math.hypot(v.body.x - goal.x, v.body.y - goal.y) < 15 &&
          Math.hypot(v.body.vx, v.body.vy) < 1.6) {
        console.log('Sweeper reached the yard', w.time.toFixed(2), 's');
        returned = true;
      }
    }
  };
  for (let tick = 0; tick < 80 * 30; tick++) room.tick();
  assert(avoided.has(562) && avoided.has(630));
  assert.equal(cleared.size, 3);
  assert(returned);
} finally { rmSync(dir, { recursive: true, force: true }); }
