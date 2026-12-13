# Bayhaven traffic re-audit · Update 609

December 13, 2026 · Priorities 3–5 from the 605 audit · Base TlKGames/gridlock main at `a44604c` · Node 24.24.0

The three reported encounters passed their focused checks. The broader traffic sample had shorter head-on waits, with additional damage events on two seeds. Population and traffic caps are unchanged.

## 3 · Sweeper queue

The hatchback was already angled away from the sweeper. Projecting that heading past the sweeper put a proposed pass off the street. A wagon blocked the sweeper's reverse path. The planner now aligns the passing target and its clearance box with the street axis. It still tests reversing space, approaching vehicles and the actual turn. When the selected driver shuttles over the same ground, the alternate driver gets a turn. The timeout now measures progress toward the reverse or passing goal.

The regression uses the three poses sampled at 31 seconds on seed 1337. Before the change the three vehicles remained stationary for the full 30-second reconstruction. Afterward the hatchback passed, the sweeper drove west and the wagon followed in 13.87 seconds. The check compares vehicle footprints before collision resolution and rejects static impacts.

A wider replay caught the sweeper accelerating into scenery when a depot recall interrupted its lane plan. Road crews now finish their street approach under normal lane control and use direct navigation for the last 20 m. Sweeper 59 retained all 900 health points through its return approach in the instrumented replay.

### Citywide observations

Four stationary observers, 140-car cap, fixed AI work budgets. Each cell gives 608 followed by 609. The longest stop counts low-speed time before a driver may have entered the standoff controller. The stopped share includes legal waits. Damage counts vehicle health drops above 15 points in one tick, so a single incident may count more than once.

| Seed | Duration | Longest head-on stop, s | Mean stopped over 12 s | Largest queue | Damage events |
|---|---:|---:|---:|---:|---:|
| 1337 | 180 s | 157.13 → 24.50 | 11% → 7% | 5 → 5 | 0 → 3 |
| 1338 | 90 s | 56.17 → 13.57 | 2% → 2% | 4 → 4 | 0 → 2 |
| 1339 | 90 s | 22.03 → 0 | 1% → 1% | 2 → 3 | 0 → 0 |

**Remaining risk.** On 1337 the new damage reports involved streetbike 1048 twice and compact 894 once, at 144–151 seconds. On 1338 they involved wagon 634 and coupe 709 at 37.3 seconds. All five reports recorded panic. These samples cannot establish whether the new routing contributed. The longest remaining wait still exceeded 12 seconds. The focused result does not establish collision-free traffic across the city.

## 4 · Flatbed pickup and return

Both 608 variants missed the 290-second limit at 2 and 5 ms per clock read. In the clear 2 ms run the truck lost its pickup before loading. In the blocked 5 ms run it loaded but repeatedly backed away from the gate.

Two deadlines competed with the search. A flatbed checking one steering candidate at a time could spend longer than the pickup timeout planning. At the yard, unfinished planning consumed the seven-second approach timer and the fallback could replace the waypoint. A complete flatbed turn now compares the steering choices for one search node before yielding. A loaded docking search compares one direction at a time. Time spent waiting for an unfinished yard search no longer counts as failed driving. The truck still checks live clearance before executing moves.

| Simulated ms per clock read | Clear, game seconds | Blocked, game seconds |
|---:|---:|---:|
| 0.01 | 114.97 | 112.43 |
| 0.1 | 116.47 | 113.53 |
| 1 | 158.57 | 118.27 |
| 2 | 182.13 | 181.17 |
| 5 | 217.37 | 245.37 |

The checked-in towing test runs the ordinary clock and both previously failing rates. It retains the pedestrian, parked-car, cross-traffic, driveway, waiting-driver and impound-slot checks. Separate assertions distinguish failure to load, reach the gate or unload.

The batches can perform more physics work between clock checks. In a supplementary replay that advanced the clock per static clearance probe, both variants also finished at 0.01, 0.025 and 0.05 ms per probe. Clear/blocked completion times were 145.93/115.07, 121.10/126.30 and 196.03/141.30 seconds. These synthetic clocks test forward progress. They do not establish real tick latency or close priority 2.

## 5 · Swiftbox deliveries

A direct route to a delivery address bypassed the siren decision. The van now joins the regular lane controller for the pull-over and replans toward its existing stop afterward. The courier waits inside during a siren hold even if the van has stopped near the address.

In the dedicated check a van ignored a silent ambulance and one on a parallel street. It pulled 2.11 m toward the curb for the rear approach, stopped and left space for the ambulance to pass without footprint overlap. It resumed, reached the original delivery stop at 19.60 seconds, sent its courier to the intended doorstep and advanced the round exactly once.

The original rear-approach check stopped only 4 of 8 on the base in this session. In the fixed-seed 609 traffic check, 7 of 8 stopped for a rear approach, including both Swiftbox vans. One sweeper was still at 2.6 m/s at the sample. All 8 stopped head-on. The ordinary-clock sample stopped 7 of 7 from the rear and 6 of 7 head-on. All counted as resumed by the existing check, which accepts leaving the siren state. The dedicated delivery check also requires forward speed over 3 m/s and actual doorstep arrival. Ambient tests select eligible moving cars at runtime, so they may sample different vehicles.

## Reproduction

Use disposable save data. For the alternate seed comparisons on 608 use the 609 traffic script so that both the room and the random stream take the supplied seed. The towing script runs its own clock mocks. The seed-1337 traffic replay uses the same defaults as the original audit.

```sh
node --import tsx scripts/traffic.ts 180 --deterministic
node --import tsx scripts/traffic.ts 90 --deterministic --seed=1338
node --import tsx scripts/traffic.ts 90 --deterministic --seed=1339
node --import tsx scripts/sirens.ts --deterministic
node --import tsx scripts/sirens.ts
node scripts/test-all.mjs --jobs 2 head-on-queue delivery-siren npc-tow heavy-tow deliveries snow-plows garage-parking trailer-backing npc-driving
npm run typecheck
npm run test:audit
npm run build
```

## Verification and performance

Nine targeted gameplay programs, ten server audit checks, TypeScript and the production build passed. Both ambient siren runs passed. This was a targeted re-audit.

The five-day hosted performance guard passed all nine limits with 631 active entities at the steady sample and 12.2 ms steady p99. Three of 600 steady ticks and 16 of 3,930 total measured ticks exceeded 33 ms. The worst was 247.2 ms, higher than either fixed-work 608 replay in the previous audit. The largest combined interval on that tick was walking at 143.63 ms. The 363 marked maneuver searches peaked at 2.51 ms combined in one tick. This sample has different traffic from 608 and does not establish a cause for the larger peak. Priority 2 remains open.

```sh
node --expose-gc --import tsx scripts/perf-guard.ts 5 --hosted --task-totals --deterministic
```
