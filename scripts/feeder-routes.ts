// Regional rail and feeder service must both run when the player enables the landmark.
import assert from 'node:assert/strict';
import { generationFor } from '../src/shared/landscape';
import { feederRoute } from '../src/shared/world/busRoute';
import { World } from '../src/server/game/world';
import { deterministic } from '../src/server/game/determinism';
import { updateAi } from '../src/server/game/ai/brain';
import { updateVehicles } from '../src/server/game/systems/movement';
import { updateBuses } from '../src/server/game/systems/buses';
import { trainPositions, updateTrains } from '../src/server/game/systems/trains';

deterministic();
for (const [seed, region, elevation, coast, river] of [
  [434867, 'plains', 20, 10, 100],
  [1234638403, 'gulf', 65, 10, 100],
  [934379068, 'northeast', 65, 50, 100],
  [512573894, 'southwest', 100, 10, 100],
  [720727319, 'northwest', 100, 50, 50],
  [1197354754, 'mountains', 0, 100, 100],
  [72883084, 'atlantic', 0, 100, 0],
  [760764, 'atlantic', 65, 100, 50], // previous stop was in an alley wall
  [4096452395, 'atlantic', 100, 0, 100], // missing railway, then stops off diagonal roads
] as const) {
  const generation = generationFor(seed, {rail: 'On'}, region);
  const w = new World(seed, 2, {elevation, coast, river, generation});
  const rail = w.city.railway, route = feederRoute(w.city);
  assert(rail && rail.stations.length >= 2, 'rail ' + seed);
  assert(route && route.stops.length >= 3, 'feeder ' + seed);
  assert(route.stops.some(s => rail.stations[route.station].exits.some(e =>
    Math.hypot(e.x - s.x, e.y - s.y) <= 240)), 'rail transfer ' + seed);
  for (const s of route.stops) {
    assert(w.map.onRoad(s.lane.x, s.lane.y) && !w.map.isWater(s.lane.x, s.lane.y), 'lane ' + seed);
    assert(!w.map.isWater(s.x, s.y) && !w.statics.resolveCircle({...s}, .35, 0, true), 'landing ' + seed);
  }
  // Run both drivers without ambient traffic. Each must return to its own
  // starting stop after serving the rest in order.
  const dt = 1 / 30;
  updateBuses(w, dt);
  updateTrains(w, dt);
  assert.equal(trainPositions(w).length, rail.spec.trains);
  const buses = [...w.vehicles.values()].filter(v => v.feeder);
  assert.equal(buses.length, 2);
  const visits = buses.map(v => [v.feeder!.next]);
  for (let tick = 0; tick < 400 * 30 && visits.some(v => v.length <= route.stops.length); tick++) {
    w.time += dt;
    w.rebuildHashes();
    updateAi(w, dt);
    updateVehicles(w, dt);
    updateBuses(w, dt);
    updateTrains(w, dt);
    for (const [i, bus] of buses.entries()) {
      const state = bus.feeder;
      assert(state, 'lost bus ' + seed);
      const last = visits[i].at(-1)!;
      if (state.dwell <= 0 || state.next === last) continue;
      assert.equal(state.next, (last + 1) % route.stops.length, 'stop order ' + seed);
      visits[i].push(state.next);
    }
  }
  assert(visits.every(v => v.length > route.stops.length), seed + ' visits ' + JSON.stringify(visits));
  console.log(seed, rail.stations.length, 'stations,', route.stops.length, 'stops, two laps verified');
}

// A saved town with an existing railway also benefits from a repaired bus
// loop. Do not upgrade its street graph or create new saved rail assets.
const old = new World(434867, 2, {
  elevation: 20, coast: 10, river: 100,
  generation: {...generationFor(434867, {rail: 'On'}, 'plains')!, version: 7},
});
assert.equal(old.city.railway?.stations.length, 2);
updateBuses(old, 1 / 30);
assert.equal([...old.vehicles.values()].filter(v => v.feeder).length, 2);
