# Branch 21 · Driveway fixtures

15 December 2026 · Bayhaven · S4-01 · based on main a5e898d (update 657)

## Changes on seed 42

| Fixture | Original position (m) | Revised position (m) |
| --- | --- | --- |
| Signal 63, fixture 2260 | 621.45, 216.81 | 621.45, 222.31 |
| Hydrant 3381 | 1415.08, 1025.72 | 1415.08, 1000.97 |

The signal stood 0.94 m from the driveway centerline. Moving the base 5.5 m along the sidewalk and extending the arm by the same amount kept the lane head at (621.45, 212.11), facing west. The attached street-name blade follows that mast. The hydrant needed a 24.75 m move on its own block because the wide apron, curb ramp and stop sign left no clear spot in the normal 16 m search.

Placement checks the flared apron against a 0.28 m signal footing radius and a 0.30 m hydrant radius including the nozzle. It runs after existing reservations, before collision indexing. Collision, signal heads, mast signs and holiday hardware share the resolved positions. If no eligible spot exists within the bounded search, the original fixture stays in place.

## Re-audit

| Seed | Fixtures | Openings | Signals | Hydrants | Remaining signal or hydrant overlaps |
| --- | ---: | ---: | ---: | ---: | ---: |
| 42 | 5,109 | 197 | 720 | 572 | 0 |
| 99 | 4,998 | 173 | 710 | 575 | 0 |
| 1337 | 4,955 | 167 | 735 | 567 | 0 |

- Compared generated layouts with update 657. Only the two fixtures above changed. Fixture types and ordering, parking and fleet openings, lots, blocks, tree positions and canopy radii, tow signs and unrelated municipal signs matched. Both new bases sit on raised sidewalk outside tree canopies. The previously excluded stop sign at (1470.09, 240.88) on seed 1337 remains in the apron and was left unchanged.
- Ran the real vehicle physics, static collision and furniture contact checks at 30 Hz, with a city bus, fire truck and heavy wrecker driving in and out at seven lateral offsets across the two mouths. Fixture contacts fell from 23 of 42 runs to zero. All 42 crossed. These are scripted low-speed passes without live traffic.
- Inspected the two entrances in Chromium with SwiftShader, including the overhead signal from the approaching lane at noon and 10 PM. Verified side and overhead heads and the attached street name. Physical GPU and live multiplayer driving remain unverified.
- Generated day 37 saves on update 657 for all three seeds, loaded them with recovery required on this branch, then saved and read them again. Version 21, seed, day and fixture counts were retained. These were synthetic saves.
- Seven targeted suites passed, along with type checking, production build, front-end budget and core audit.

## Repeatable checks

```sh
node scripts/test-all.mjs --jobs 2 driveway-fixtures render-streaming garage-parking heavy-tow npc-tow tow-yards save-backup
npm run typecheck
npm run build
node --import tsx scripts/front-budget.ts
npm run test:audit
```

The new driveway-fixtures test checks footprint edges, all openings and lane-head positions in the three layouts, plus both directions at the two original conflicts. The cross-version comparisons and visual checks used separate fixtures.
