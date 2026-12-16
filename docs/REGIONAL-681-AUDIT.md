# Rush hour · Branch 19 · #681

December 16, 2026 · TlKGames/gridlock · Parent `e79f3adb`

## Playtest in Bayhaven

On seed 1337, watch the streets around Northgate Station from 6 AM to 8 AM. Look for a sedan parking near the 8 AM workplace (lot 384). At Market Street, watch for two workers transferring from the feeder bus to the L before their 9 AM shifts. Inspect the workers or ask about Work to learn their hometown and route. Check Ashgrove South for the other end of the line.

The [regional planner](../src/server/game/regionalCommute.ts) uses the existing Bayhaven road network, bus stops and rail stations. No second map or interstate crossing is simulated. Each town has three hiring slots. The first prefers driving, the second takes the L and the third tries a bus connection first. When service is unavailable the planner tries rail, road and finally the original walk where possible. Travel allowances include service waits. They do not guarantee punctuality.

[Outside workers](../src/server/game/outsideWorkers.ts) use the city clock offscreen. Visible trips use vehicle AI, parking and actual transit seats. On departure they try to retrieve their car or ride back. An overnight cutoff ends lingering return trips before the next shift. A reload reconstructs a trip from its schedule rather than saving a temporary car or seat.

## Results

With the same population settings, the isolated traffic test kept six workplaces in view on seed 1337. It ran 302,400 movement steps at 30 Hz over seven game days. Every day two drivers, two direct train riders and two bus-to-train riders reached work. Of 42 arrivals, 40 reached the job by shift start. One was late on each of days five and six. The test verifies inbound arrivals. It does not prove that every return ride finished before the cutoff. Suspending feeder stops selected the train, disabling trains selected cars, and restoring service restored the original choices.

The [housing market](../src/server/game/housing.ts) gives local movers first choice. After seven game days an off-duty worker with a valid job can buy an affordable, empty home. Bayhaven allows one such purchase per day. An old save without hire dates starts the waiting period on load. The controlled sale test rejected an early and an unaffordable purchase, then added one local with the same name and employer. Vacancies stayed constant. Reload and hiring did not reuse the former outside ID.

A separate hourly simulation advanced housing, outside workers, prices, family life and homelessness for 30 days. Both started with 8,220 local records and six outside hires. These are census records, including past residents. Ordinary migration also changes the totals.

| Day | Branch 18 local records | Branch 19 local records | Branch 19 outside hires | Cumulative commuter purchases |
|---:|---:|---:|---:|---:|
| 7 | 8,423 | 8,429 | 5 | 1 |
| 14 | 8,585 | 8,566 | 6 | 4 |
| 21 | 8,713 | 8,715 | 6 | 7 |
| 28 | 8,840 | 8,830 | 6 | 9 |
| 30 | 8,842 | 8,843 | 6 | 11 |

The annual census test produced 8,317 records across uninterrupted, sliced and shutdown saves. The 30-day resident index test passed on seeds 1337 and 1338, including reload.

## Full-room timing

A simulated player stood near lot 384. Each revision ran alone with default population, in-memory storage, the clock starting 72 game minutes before the original station walk, and phase timing enabled. The sample excludes the first 150 of 2,100 ticks. This is one short server comparison without live network or rendering load.

| Revision | Median | p95 | p99 | Worst | Over 33 ms |
|---|---:|---:|---:|---:|---:|
| Branch 18 | 3.26 ms | 7.16 ms | 9.58 ms | 106.54 ms | 4 / 1,950 |
| Branch 19 | 2.58 ms | 5.98 ms | 8.02 ms | 97.27 ms | 3 / 1,950 |

**The 33 ms target remains unmet.** NPC AI accounted for 64.08 ms of the slowest measured Branch 19 tick. Movement and transit accounted for 35.70 ms of another tick. Peaks varied across runs, including a 512.90 ms Branch 19 outlier in an earlier uninstrumented sample. These observations do not establish a speedup or isolate a single cause.

## Repeat the checks

```sh
GRIDLOCK_STORE=memory node --import tsx scripts/regional-commute.ts --week
node scripts/test-all.mjs regional-commute outside-workers bus-boarding npc-rail npc-bus npc-commute annual-census census resident-indexes migration family-life economy-payroll conversations persistence housing building-inspection npc-life determinism --jobs 3
npm run typecheck
npm run test:audit
npm run build
```

Chromium checked 78 menu screens at nine viewport sizes. The tests used simulated players. Live multiplayer and production deployment were outside this branch audit.
