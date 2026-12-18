// Recorded generation failures. Leave a light and a heavy vehicle in the road
// together, and exercise the dispatchers with transit and collision resolution.
import assert from 'node:assert/strict';
import { generationFor } from '../src/shared/landscape';
import { vehicleIndex } from '../src/shared/packs';
import { impound, heavyImpound } from '../src/shared/world/impound';
import { World } from '../src/server/game/world';
import { deterministic } from '../src/server/game/determinism';
import { spawnVehicle } from '../src/server/game/factory';
import { updateAi } from '../src/server/game/ai/brain';
import { updateVehicles } from '../src/server/game/systems/movement';
import { resolveContacts } from '../src/server/game/systems/contacts';
import { updateBuses } from '../src/server/game/systems/buses';
import { updateTrains } from '../src/server/game/systems/trains';
import { updateTowing, towStatus, recoveryMarker } from '../src/server/game/systems/towing';

const cases = [
  [39894, 0, 0, 0, 'gulf'],
  [434867, 20, 10, 100, 'plains'],
  [760764, 65, 100, 50, 'atlantic'],
  [960117, 100, 100, 100, 'mountains'],
  [720727319, 100, 50, 50, 'northwest'],
] as const;

deterministic();
const dt = 1 / 30;
function replay([seed, elevation, coast, river, region]: typeof cases[number]) {
  const generation = generationFor(seed, {rail:'On'}, region)!;
  const w = new World(seed, 2, { elevation, coast, river, generation });
  const jobs = [impound(w.city)!, heavyImpound(w.city)!].map((yard, i) => {
    const node = w.map.nearestNode(yard.x + (i ? -280 : 420), yard.y + (i ? 210 : -250));
    const car = spawnVehicle(w, vehicleIndex(i ? 'bus' : 'suv'), node.x, node.y, 0.3, 3, {owner:'test:car'+i});
    const record = w.registry.get(car)!;
    return {yard, node, car, record, loaded: false, delivered: 0};
  });
  function advance() {
    w.time += dt;
    w.rebuildHashes();
    updateAi(w, dt);
    updateTowing(w, dt);
    updateVehicles(w, dt);
    updateTrains(w, dt);
    updateBuses(w, dt);
    w.rebuildHashes();
    resolveContacts(w);
  }
  for (let tick = 1; tick <= 600 * 30; tick++) {
    advance();
    for (const job of jobs) {
      const {car, record} = job;
      if (car.towedBy) job.loaded = true;
      if (!job.delivered && record.impoundBay !== undefined && record.slot) {
        assert(job.loaded && !car.towedBy && job.yard.bays.includes(record.impoundBay));
        assert.equal(record.slot, 'parking:' + record.impoundBay);
        job.delivered = Math.ceil(tick / 30);
      }
    }
    if (jobs.every(j => j.delivered) &&
        recoveryMarker(w, 'regular')?.state === 'standby' && recoveryMarker(w, 'heavy')?.state === 'standby') break;
  }
  for (const [i, job] of jobs.entries()) {
    const status = seed + ' ' + towStatus(w, !!i);
    assert(job.delivered, status);
    assert.equal(recoveryMarker(w, i ? 'heavy' : 'regular')?.state, 'standby', status);
  }
  // A returned unit must resume scanning and claim a fresh call. Reuse
  // the same junctions, now cleared, and check the new vehicles by VIN.
  const standby = Math.ceil(w.time);
  const calls = jobs.map(({node}, i) => {
    const next = spawnVehicle(w, vehicleIndex(i ? 'bus' : 'suv'), node.x, node.y, 0.3, 3, {owner:'test:second'+i});
    return w.registry.get(next)!;
  });
  for (let tick = 0; tick < 30 * 30 && calls.some(r => r.towReservation === undefined); tick++) advance();
  for (const [i, record] of calls.entries()) {
    assert(record.towReservation !== undefined && jobs[i].yard.bays.includes(record.towReservation),
      seed + ' second call ' + towStatus(w, !!i));
  }
  console.log(seed, 'SUV / bus delivery seconds', jobs.map(j => j.delivered), 'standby', standby, 'second calls', Math.ceil(w.time));
}
for (const scenario of cases) {
  replay(scenario);
  global.gc?.();
}
