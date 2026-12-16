# Vehicle access · Branch 05 · #667

December 16, 2026 · [Base on TlKGames main](https://github.com/TlKGames/gridlock/commit/17a937cd909aad2699dbcdf6e6cadb51563935fb)

## What changed

[Vehicle access](../src/server/game/vehicleAccess.ts) resolves a live vehicle or an unloaded registration by VIN. Checking a registration leaves the car unloaded. The registered owner takes precedence over a reused player ID. Temporary assignments follow the registration through streaming and expire with their activity. They are never written into a character save.

| Situation | Expected behavior |
|---|---|
| Owner or household | Drive the registered car when available. A different car in the same space inherits no rights. |
| Another player driving | A free passenger seat allows entry without ignition. The driver's seat stays occupied. |
| Ordinary parked car | A matching key avoids the immediate theft charge. It does not transfer ownership or prevent a missing-car report. Ordinary theft remains possible. |
| Story or valet assignment | Only the assigned driver can drive until release. Cancelling a delivery releases the car. |
| Speedway loan | Only the assigned racer can use the loaner. Reconnecting cannot recreate it from the new character snapshot. The original is reserved until race cleanup. |
| Tow and impound | Entry, reconnect and delivery are blocked in transit. Only the registered owner can collect the car once parked. |

Inspect a road vehicle to see **Driver access**. Branch 06 covers persistent random locks, value-based odds and skill progression. Branch 05 adds no new required save fields.

## Re-audit

All 21 targeted suites and 10 server audit checks passed. TypeScript and the production build passed. The browser layout check visited 88 screens at each of nine viewport sizes without reporting overflow.

[Vehicle access regression](../scripts/vehicle-access.ts) uses two simulated players, including actual entry inputs. It exercises occupied seats, a matching key, mission assignment, parking, unloading, replacement in the old bay, towing state, pickup, valet cancellation, a real race grid and loading a registration without driver metadata. The tow suites separately exercise dispatched recovery.

```sh
node scripts/test-all.mjs vehicle-access stolen-vehicles garage-parking heavy-tow npc-tow tow-yards race-classes races street-loop inventory garage vehicle-streaming story-checkpoints story-1.3 story-1.5 building-inspection insurance-claims persistence stables stored-animals save-off-tick --jobs 3
npm run typecheck
npm run build
npm run test:audit
node --import tsx scripts/front-labels.ts 'http://127.0.0.1:5343/?mute'
```

Run the last check against a local server on port 5343. These are targeted regressions. A live two-player playtest remains useful before merging, particularly for disconnecting during delivery and returning a loaner while another player watches the original car.

## Busy-room comparison

One run per revision with `node --expose-gc --import tsx scripts/performance.ts 2 busy`, seed 1337, three simulated observers and 3,600 ticks. Percentiles show the higher of the two minute samples.

| Metric | Main #666 | Branch #667 |
|---|---:|---:|
| Mean tick | 6.34 ms | 6.05 ms |
| Highest minute p95 | 11.61 ms | 10.26 ms |
| Highest minute p99 | 15.44 ms | 13.99 ms |
| Worst tick | 73.3 ms | 46.6 ms |
| Ticks over 33.33 ms | 1 | 2 |
| Ticks over 50 ms | 1 | 0 |

The branch missed budget on ticks 1 and 642. Population work took 33.8 ms on the worst tick. Counts of active entities varied between runs. This short comparison cannot establish a speedup or guarantee the tick budget in a live room.
