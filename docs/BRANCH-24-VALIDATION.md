# Branch 24 · Bayhaven street and skyline review

15 December 2026 · main 5f898f1 · update 660 · seed 1337

## Decision

The five art variants are pending review. This commit contains the audit and regression checks only. It leaves the renderer, simulation, collision, district generation and player-facing release notes unchanged.

| Preview | Finding |
| --- | --- |
| Glazed doors | A brighter frame and warm top rail separate the entrance from nearby lit windows at 10 PM. Sampled Crown Center lot 1499 during the day and at night. |
| Snowbanks | Cooling the road-facing slope is hard to see against a fully snow-covered street. This is the weakest change. |
| Rural road edges | White lines give a continuous reference on the summer approach. Existing snow coverage can obscure them in winter. The sample excludes parking lanes and bridges. |
| District landmarks | Tinting one tall building each in Crown Center, Exchange Row, Midtown and Lantern Square helps at skyline level. Visibility depends on approach and intervening buildings. |
| Dog | A stepped tail, light muzzle and chest, and dark eyes clarify the profile. The procedural model retained four moving legs and five calls. Triangles increased from 156 to 216 in the isolated pose check. |

## Repeatable checks

Run `node scripts/test-all.mjs bayhaven-readability` from the repository root. The test includes the original 37 active camera targets and the 57 indirect model names across seven GLB packs. All names also resolved through the browser model loaders. Registry availability alone does not establish that every item appears in normal play. The dog has no dedicated GLB key and uses the built-in model.

Gannet Point's authored seed (81.92, 1966.08) lies inside the airport site, beyond the street grid. A direct district lookup there returns -1. Both the runway camera (149, 1919) and terminal center (295, 1684) resolve to Gannet Point. Cobalt Bay still has zero cells and its nominal point resolves to Gannet Point. No map reassignment was attempted.

## Paired rendering audit

Chromium WebGL with SwiftShader, Medium, shadows off, 54° field of view, 220 m far plane. At each target (x, y), aim from (x, 67, y + 85) at (x, 0, y). Capture 288 × 162 frames at noon and 10 PM in July and January with winter snow enabled in January. All 148 targets per build rendered. The measurements below compare main to the combined preview.

| Measure | Main | Preview |
| --- | ---: | ---: |
| Peak district draw calls | 574 | 574 |
| Peak triangles | 1,161,517 | 1,161,315 |
| Peak renderer geometry count | 1,319 | 1,318 |
| Peak texture count | 107 | 107 |
| Unique scene geometry and instance buffer bytes at first Crown Center view | 52,681,466 | 52,692,386 |
| Peak calls on the 41-frame rural approach | 128 | 128 |

Individual district draw counts varied by up to two calls in either direction. Streaming tiles and particles can vary between captures. The buffer sample counts shared backing arrays once and excludes textures, driver allocations and the rest of the JavaScript heap.

The road camera moved from x = 2490 to 2510 at z = 90, 2.3 m above the ground, looking 25 m ahead. Half-meter steps represent 20 m/s at 25 ms intervals. Five additional points per season and hour checked sight lines. These scripted positions measure visual continuity. Hardware FPS, live driving and human recognition at speed remain unverified.

## Validation

TypeScript, production build, front-end budget, npm run test:audit and the seven targeted suites passed on the combined preview. The targeted suites were bayhaven-readability, exterior-doorways, driveway-fixtures, render-streaming, snow-state, map-navigation and road-use. Separate Bayhaven airport-site, airport-terminal and doors checks also passed. The airport boundary assertion was subsequently added to the regression suite.

The audit-only branch passed the final typecheck, production build, front-end budget and all seven targeted suites again.
