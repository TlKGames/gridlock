// Switch a minivan's destination mid-turn. Run both aisle conditions in every check.
import { actor, checkSpace, dt, trace, fixture } from './junction-fixture';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnVehicle, removeVehicle } from '../src/server/game/factory';
import type { Vehicle } from '../src/server/game/entities';
import { bypassClear } from '../src/server/game/ai/manoeuvres';
import { vehicleIndex } from '../src/shared/packs';
import { destination } from '../src/server/game/ai/commute';
import { cruise } from '../src/server/game/ai/driving';
import { laneOf } from '../src/server/game/ai/route';
import { resolveContacts } from '../src/server/game/systems/contacts';
import { updateVehicles } from '../src/server/game/systems/movement';
import { lotLayout } from '../src/shared/world/parkingLayout';

const dir = mkdtempSync(join(tmpdir(), 'gridlock-bypass-'));
process.env.GRIDLOCK_DATA = dir;
try {
  const w = fixture(1340, 210);
  const index = w.city.parking.findIndex(p => Math.hypot(p.x - 954.78, p.y - 776.08) < 0.5);
  assert(index >= 0);
  const spot = w.city.parking[index], lot = spot.lot!;
  const gate = lotLayout(w.city.lots[lot])!;
  assert(gate.fy === 1 && gate.rows === 2 && Math.cos(spot.angle) > 0.99);
  const street = w.map.nearestSegment(gate.x, gate.y + 3).seg;
  const approach = laneOf(w, street, -1, 0);
  const arrival = {
    lot, street, entrance: gate, curb: gate, pullOver: gate, indoors: false,
    publicLot: { ...gate, street, bays: [{ spot, index }] }
  };
  const next = destination(w, 1200);
  assert(next.lot !== lot);
  for (const blocked of [false, true]) {
    w.vehicles.clear(); w.peds.clear(); w.time = 0;
    const row = w.city.parking.flatMap((p, i) => {
      if (p.lot !== lot || Math.abs(p.x - spot.x) > 0.1 || p.y <= spot.y) return [];
      const car = spawnVehicle(w, vehicleIndex('wagon'), p.x, p.y, p.angle);
      car.spot = i; car.ctl.handbrake = true;
      return [{ car, i, p }];
    });
    assert.equal(row.length, 3);
    for (const [i, p] of w.city.parking.entries()) if (p.lot === lot && p.x < gate.x && p.y > spot.y) {
      const car = spawnVehicle(w, vehicleIndex('sedan'), p.x, p.y, p.angle);
      car.spot = i; car.ctl.handbrake = true; row.push({ car, i, p });
    }
    assert.equal(row.length, 6);
    const { car: v, ped } = actor(w, 'minivan', gate.x + 10, approach.sy, Math.PI);
    ped.commute = arrival;
    let obstruction: Vehicle | undefined;
    let movement = 0, contacts = 0, exited = 0, cleared = 0, reversed = false, change = -1;
    w.traceContact = (a, b) => { if (a === v || b === v || a === obstruction || b === obstruction || row.some(r => r.car === a || r.car === b)) contacts++; };
    for (let tick = 0; tick < 81 * 30; tick++) {
      if (change < 0 && v.body.y < gate.y && v.body.x > spot.x - 2.5 && Math.cos(v.body.angle) > 0.9) {
        assert.equal(v.parkingTarget?.index, index);
        change = tick;
        ped.commute = next;
        if (blocked) {
          obstruction = spawnVehicle(w, vehicleIndex('sedan'), gate.x, gate.y - 10, 0);
          obstruction.ctl.handbrake = true;
          assert(obstruction.spec.id === 'sedan' && obstruction.body.y > v.body.y && obstruction.body.y < gate.y);
        }
      }
      if (obstruction && tick === change + 300) { removeVehicle(w, obstruction); obstruction = undefined; }
      w.time += dt; w.rebuildHashes();
      cruise(w, v, ped, dt, false, ped.commute);
      updateVehicles(w, dt);
      w.rebuildHashes();
      checkSpace(w, v);
      resolveContacts(w);
      if (tick % 60 === 0) trace(w, v, obstruction ?? row[2].car);
      assert(v.seats[0] === ped.id && !v.towedBy);
      if (v.departureBay === index && v.body.vx < -0.5) reversed = true;
      if (obstruction) assert(v.body.y < obstruction.body.y);
      if (change >= 0 && v.body.y > 797 && !exited) exited = w.time;
      for (const { car, i, p } of row) {
        assert(w.vehicles.has(car.id) && !car.seats[0] && car.spot === i);
        movement = Math.max(movement, Math.hypot(car.body.x - p.x, car.body.y - p.y));
      }
      if (exited && v.body.x < 930) {
        assert.equal(ped.commute?.lot, 1200);
        assert.equal(v.departureBay, undefined);
        cleared = w.time;
        break;
      }
    }
    console.log({ blocked, change, contacts, movement, reversed, exited, cleared });
    assert(change >= 0 && reversed && exited && cleared && cleared - change * dt < 41);
    assert.equal(contacts, 0);
    assert(movement < 0.01);
  }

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
