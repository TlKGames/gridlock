# Bayhaven #606 · Interior routing and ambulance response

December 13, 2026 · Node 24.24.0 · Compared with main at a32f557

**Priority 1 passed the targeted re-audit.** The fallback in `doorOf` now reads the building assigned to the interior. Its own frontage takes precedence over the lot direction. Explicit doors still take precedence over both.

## Results

The #605 scan sampled 26,365 interior centres across seeds 1337–1346. Each row counts affected interiors. The two exception rows overlap.

| Measurement | Main | Fix |
| --- | ---: | ---: |
| Street destination exceptions | 303 | 0 |
| Walking exit exceptions | 303 | 0 |
| Computed doors over 1.6 m from the recorded entrance | 30 | 0 |
| Misplaced residential pins, tracked under priority 6 | 97 | 97 |

A second pass confirmed the street approach was four metres outward from the resolved door and the walking waypoint was within three metres of it in every sampled room. This checks destinations. Physical traversal was tested separately on seed 606 and in the farmhouse replay.

On seed 1337, lot 28, a witness stood at the centre of the house and a resident went down one metre east with four seconds already elapsed. On main, dispatch repeatedly threw and no crew was assigned in 180 seconds. On the branch a medic loaded the resident onto a gurney about 100 seconds after the call began. The permanent test fixes the injury to allow treatment on site and verifies the rescuer belonged to the assigned crew. Both runs recorded revival after 96.7 simulated seconds. Hospital arrival for this farmhouse was not measured.

## Coverage and limits

TypeScript, production build and ten server audit checks passed. All twelve related gameplay checks passed, as did the new farmhouse test. During test development one interior run missed two walk-ins and failed the routing and desk assertions. With the original Room import order restored the final interior check passed five consecutive runs. The separate plain-interiors build timer passed at 1,035 and 1,059 ms and exceeded 1,500 ms at 1,771 and 1,585 ms. Its layout checks passed. The timing limit is unchanged.

This re-audit covers priority 1 and adjacent systems. The other priorities and the full nightly suite were outside this run.

```sh
npm run typecheck
npm run build
npm run test:audit
node scripts/test-all.mjs --jobs 3 room-geometry deliveries indoors witnesses npc-interactions npc-walking npc-commute interiors storeys-walk medics prison revive
node scripts/test-all.mjs interior-medics
node scripts/test-all.mjs --jobs 1 plain-interiors
```
