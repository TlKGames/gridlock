# Bayhaven parking row · Update 626

December 13, 2026 · Priority 6 from audit 620 · Based on TlKGames main at `453272f`

## What caused the collision

In the 1340 replay, minivan 1129 was turning into bay 1371 in parking lot 1327. At 129.10 seconds the resident's scheduled destination changed from lot 1492 to 1200. At 129.13 seconds street navigation discarded the parking target while the minivan was still inside the lot. It stopped for wagon 942, then tried to bypass it. The adjacent lane check missed the front corner swinging into the wagon. At 131.77 seconds the van struck at 2.70 m/s. The wagon pushed sports car 322 into sedan 321. The damage counter missed all three contacts.

A driver interrupted inside a lot now uses the original bay's departure path and checks the aisle before resuming street navigation toward the new destination. For street bypasses, the driver also simulates eight 0.1-second steps with the proposed steering and speed, including the vehicle being passed. An unsafe arc triggers braking and a five-second retry delay so the existing detour planner has time to run. Collision response, parking dimensions and traffic population are unchanged.

## Re-audit

Four stationary observers, 30 Hz, 210 seconds on seed 1340. The blocked replay adds a stationary sedan across the aisle at 129.10 seconds and removes it ten seconds later. Both checks follow the same driver, require a reverse departure, and check vehicle and pedestrian overlap before collision resolution through the westbound checkpoint.

| Measurement | Update 625 | Update 626 | Update 626 with obstruction |
| --- | ---: | ---: | ---: |
| Wagon movement | 6.57 m | 0 m | 0 m |
| Sports car movement | 6.58 m | 0 m | 0 m |
| Sedan movement | 4.27 m | 0 m | 0 m |
| Minivan and wagon contact | 12.97 s | 0 s | 0 s |
| Wagon and sports car contact | 14.70 s | 0 s | 0 s |
| Sports car and sedan contact | 68.20 s | 0 s | 0 s |
| Reached street, y > 797 m | 154.00 s | 142.30 s | 151.70 s |
| Continued west, x < 930 m | 155.13 s | 149.23 s | 158.63 s |

Movement is measured from the actual parked positions at the schedule change. The original displacements use the 209.53-second sample. Contact time counts distinct physics ticks per pair divided by 30. A sustained overlap can produce many records for one incident.

Both revised runs recorded zero movement throughout the remaining replay for the three empty cars. The separate steering control recreates the stopped pose, rejects the old full-lock arc with the wagon present and allows it after the wagon is moved clear.

## Remaining traffic observations

The normal replay's citywide stopped share stayed at 4% and AI damage hits stayed at zero. The peak cluster grew from two to three vehicles and the longest recorded head-on stop rose from zero to 12.20 seconds. Horns fell from 21 to 19.

In the obstructed replay the minivan later contacted occupied coupe 1301 near (880, 775) at 178.47 seconds, after leaving the parking area. The pair recorded 1.30 seconds of contact without losing HP. The minivan was yielding to a detour at 209.53 seconds. This is a separate unresolved encounter. The parking checks establish safe exit and progress past the checkpoint, without establishing completion of the whole commute.

## Repeat the focused checks

```sh
node --import tsx scripts/parking-bypass.ts
node --import tsx scripts/parking-bypass.ts --blocked
node --import tsx scripts/traffic.ts 210 --deterministic --seed=1340 --contacts --watch=1129,942,322,321
node scripts/test-all.mjs --jobs 3 junction-queue junction-exit sweeper-queue head-on-queue garage-parking npc-driving determinism
npm run typecheck
npm run build
npm run test:audit
```

Both parking runs, the seven related regression checks, TypeScript, the production build and all ten audit checks passed. This focused simulation audit excludes live multiplayer and a full repository test run.
