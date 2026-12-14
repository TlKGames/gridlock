// Seed 1340 changes a resident's destination during the turn into bay 1371.
// Run the obstructed variant in a fresh process to preserve the original spawn order.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Room } from '../src/server/room';
import { deterministic } from '../src/server/game/determinism';
import { spawnVehicle, removeVehicle } from '../src/server/game/factory';
import type { Vehicle } from '../src/server/game/entities';
import { bypassClear } from '../src/server/game/ai/manoeuvres';
import { vehicleIndex } from '../src/shared/packs';
import { Rng } from '../src/shared/rng';
import { observers, checkSpace } from './junction-fixture';

const dir = mkdtempSync(join(tmpdir(), 'gridlock-bypass-'));
process.env.GRIDLOCK_DATA = dir;
try {
  deterministic();
  const rng = new Rng(1340);
  Math.random = () => rng.next();
  const room = new Room('TRAF', 1340);
  room.stop();
  observers(room);
  const w = room.world;
  const blocked = process.argv.includes('--blocked');
  const row = new Map([[942, 1369], [322, 1367], [321, 1365]]);
  const start = new Map<number, { x: number; y: number }>();
  let obstruction: Vehicle | undefined;
  let movement = 0, contacts = 0, exited = 0, cleared = 0, reversed = false;
  const change = 129 * 30 + 3;
  w.traceContact = (a, b) => {
    if (w.time >= 129 && (row.has(a.id) || row.has(b.id) || a === obstruction || b === obstruction)) contacts++;
  };
  w.traceStep = (subject, phase) => {
    if (subject !== 'room' || phase !== 'Entity collisions' || w.time < 129 || cleared) return;
    const v = w.vehicles.get(1129)!;
    assert(v && v.spec.id === 'minivan' && v.seats[0] === 1130 && !v.towedBy);
    checkSpace(w, v);
    if (v.departureBay === 1371 && v.body.vx < -0.5) reversed = true;
    if (obstruction) assert(v.body.y < obstruction.body.y);
    if (v.body.y > 797 && !exited) exited = w.time;
    if (exited && v.body.x < 930) {
      assert.equal(w.peds.get(1130)?.commute?.lot, 1200);
      assert.equal(v.departureBay, undefined);
      cleared = w.time;
    }
  };
  for (let tick = 0; tick < 210 * 30; tick++) {
    if (tick === change) {
      assert.equal(w.vehicles.get(1129)?.parkingTarget?.index, 1371);
      assert.equal(w.peds.get(1130)?.commute?.lot, 1200);
      for (const id of row.keys()) start.set(id, { ...w.vehicles.get(id)!.body });
      if (blocked) {
        obstruction = spawnVehicle(w, vehicleIndex('sedan'), 947.58, 782, 0);
        obstruction.ctl.handbrake = true;
      }
    }
    if (obstruction && tick === change + 300) {
      removeVehicle(w, obstruction);
      obstruction = undefined;
    }
    room.tick();
    for (const [id, origin] of start) {
      const car = w.vehicles.get(id)!;
      assert(car && !car.seats[0] && car.spot === row.get(id));
      movement = Math.max(movement, Math.hypot(car.body.x - origin.x, car.body.y - origin.y));
    }
  }
  console.log({ blocked, contacts, movement, reversed, exited, cleared });
  assert(reversed && exited && cleared && cleared < 170);
  assert.equal(contacts, 0);
  assert(movement < 0.01);

  // Recreate the stopped pose just before the old bypass. The full-lock
  // turn clips the wagon even though the adjacent lane is empty.
  w.vehicles.clear();
  w.peds.clear();
  const van = spawnVehicle(w, vehicleIndex('minivan'), 952.381, 776.592, 0.124);
  const wagon = spawnVehicle(w, vehicleIndex('wagon'), 954.318, 779.657, 6.292);
  w.rebuildHashes();
  van.ctl.steer = 1;
  assert(!bypassClear(w, van, 4));
  wagon.body.y += 10;
  w.rebuildHashes();
  assert(bypassClear(w, van, 4));
} finally { rmSync(dir, { recursive: true, force: true }); }
