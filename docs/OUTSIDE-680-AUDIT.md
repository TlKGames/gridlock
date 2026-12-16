# Outside hires · Branch 18 · #680

December 16, 2026 · TlKGames/gridlock · Parent `ccc953c3`

## Playtest on seed 1337

Go to Northgate Station around 7:20 AM. Watch for an incoming commuter walking to work for the 8 AM shift. Inspect them and ask about **Work**. Their name, profession, hometown, entry station and work hours should agree with their assignment. Inspect the workplace to see them on the roster. Return at the end of the shift and follow them back to the station.

| Hometown | Entry on the default seed | Maximum workers |
|---|---|---:|
| Cedar Vale | Northgate Station | 3 |
| Port Alder | Ashgrove South Station | 3 |

The town names and limits are initial Bayhaven settings. The first and last stations come from each generated map. Only the walk within Bayhaven is simulated here. Branch 19 covers travel by car, bus and train and the option of moving into local housing.

## Hiring and saves

- The [outside roster](../src/server/game/outsideWorkers.ts) starts after local census and service hiring. Daily recruitment uses vacancies remaining after local job search and household moves. Outside workers take at most one ordinary firm opening per lot. They cannot take a specialist post or a second job.
- Workers have stable IDs, professions and shifts. They count toward employer staffing, building inspection and player-owned firm payroll. They stay outside local household membership, vehicle allocation and housing demand.
- Reload checks the employer, worker, capacity and walking route. An invalid assignment releases the opening. The saved identity and route determine the worker's position from the clock when the area loads. Exact mid-walk delays are not saved.
- The initial design limits candidates to nearby firms within 180 m of a station exit, with a walk of at most 180 game minutes each way. A visible worker delayed by a crossing gets up to 90 extra game minutes to reach the exit.

## Re-audit

The [automated test](../scripts/outside-workers.ts) synchronized six starts to observe both ends of the line. All six walked to their assigned workplaces using NPC movement and collision handling. All returned within two meters of their station exits before removal. The test advanced the clock through the middle of the shift. It also checked conversation, inspection, payroll, save restoration, local priority, reopening a vacancy, duplicate identity rejection and a missing station.

A separate local server run used the default timetable and a player near Northgate. The worker reached lot 384 and remained there through tick 2,100. In an offscreen schedule check, seeds 1337, 1338 and 2026 each logged 144 worker-hours over three game days with stable vacancy and household counts. Seed 1338 used Ashgrove Station for the southern entrance.

All 19 selected regression suites passed, along with typechecking, the production build and the repository audit. Chromium checked 80 menu screens at each of nine viewport sizes.

The tests used simulated players. No manual multiplayer playthrough or production deployment was performed.

## Repeat the core checks

```sh
node scripts/test-all.mjs outside-workers npc-commute census migration conversations economy-payroll
```
