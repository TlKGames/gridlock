# Branch 23 · Feeder bus boarding

15 December 2026 · Bayhaven · P6-02 · main 539ff07 (update 659)

## Frequency before the change

Six fresh deterministic rooms ran for four game hours each at the normal clock rate. One observer stood at the first stop. Both feeders ran with the normal population. No passengers were assigned manually. The counts below group new passenger IDs by bus and two-tick window, the nominal 15 Hz snapshot cadence. These are simulated boardings across the route, including stops outside the observer's view.

| Seed | Local game time | Stop visits | Singles | Pairs | Triples | Riders |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1337 | 6–10 AM | 16 | 4 | 2 | 0 | 8 |
| 1337 | 4–8 PM | 16 | 4 | 0 | 0 | 4 |
| 42 | 6–10 AM | 15 | 1 | 1 | 2 | 9 |
| 42 | 4–8 PM | 17 | 6 | 0 | 0 | 6 |
| 7 | 6–10 AM | 14 | 5 | 4 | 0 | 13 |
| 7 | 4–8 PM | 13 | 6 | 1 | 0 | 8 |
| Total | | 91 | 26 | 8 | 2 | 48 |

Ten of 36 boarding groups had multiple passengers. They accounted for 22 of 48 riders. Five simultaneous boardings occurred only in the staged case.

## Presentation and limits

The client reuses the existing street model of a visible NPC whose ID moves into a feeder passenger seat. It walks to the nearer of the two right-side door seams, steps up, then gives way to the seated model. People at the same door finish at least 0.42 seconds apart. Both doors can serve riders at once. The timing is visual only. Server seats, passenger counts, route logic, the eight-second dwell and network messages are unchanged.

The effect is limited to visible feeders within 60 m and passengers already seen on the curb side. A late join or an unseen passenger gets the ordinary seat immediately. An interrupted approach ends when the bus leaves, the seat clears or the pedestrian comes back. The bus body retains its existing static doors. The short approach does not pathfind around other pedestrians or street furniture.

## Re-audit

- Five walkers in the first stop's snapshot moved into five passenger seats in the next snapshot. All IDs persisted. Each rider had four fellow passengers. At 60 Hz the seat handoffs occurred at frames 127, 132, 152, 177 and 203, finishing in 3.38 seconds.
- A Chromium WebGL replay passed the recorded rows through WorldView and checked the pedestrian and seat maps for 320 frames. Each rider had exactly one model each frame. No walkers remained after the handoffs. Inspected both approach paths against the rendered bus.
- Replayed ordinary single, pair and triple starting offsets from the rush runs. All completed in 1.97–2.53 seconds. Late join and ordinary traffic skipped the approach. Departure, hiding the bus, moving it away and removing it cleared active walkers. Also tested the opposite heading, player exclusion, reappearance, empty seats and a delayed frame.
- The full feeder loop served seven stops, including player boarding and exit and transfer to the L. The train round trip, passenger controls, seat counts, station exit, chase camera, map, fades, snapshot sharing and passenger smoothness passed. Typecheck, production build, front-end budget and core, socket and lobby audits passed.
- Tests used local simulation and software WebGL. No public-server or hardware playtest.

## Repeatable checks

Run each rush sample in a fresh process. Change 6 to 16 for the afternoon and repeat for seeds 42 and 7.

```sh
node --import tsx scripts/universe.ts bayhaven bus-rush 6 1337
node scripts/test-all.mjs --jobs 2 bus-boarding npc-bus npc-rail train-chase snapshot-sharing
node --import tsx scripts/universe.ts bayhaven trains
node --import tsx scripts/universe.ts bayhaven npc-transit
node --import tsx scripts/universe.ts bayhaven passenger-smooth
npm run typecheck
npm run test:audit
npm run build
node --import tsx scripts/front-budget.ts
```
