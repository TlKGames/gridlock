# Branch 15 · Interior ceilings and roof access

December 15, 2026 · B5-02 and B5-03 · Bayhaven · Base `b2dc480` (Update 651)

## Findings and fixes

On seed 1337, 14 of 40 ground-floor layouts had no ceiling finish. The 25
affected rooms now have dedicated finishes and fixtures. The three club
styles keep dim pin lights. Unrecognized modern layouts fall back to office
panels. The backing plane leaves fitted stair openings clear.

On the first roof, the camera matched the shop below by map position and
put its backing plane at 15.52 m. Room lookup now uses the same elevation
check as the cutaway. Pulling back to overhead also refreshes the room
and clearance. The backing plane stays at the room's wall height.

On the second roof, removing that plane exposed another problem. A ray
from the first-person camera hit the underside of the stair housing at
13.72 m. The ladder ended inside it. Across the city, 95 landings were
inside housings and another 16 were within 0.5 m. The shared client and
server placement code skips those candidates. All 770 ladders remain
on this seed and all clear the housing. Use matching client and server
builds because some ladder locations changed.

| Building | Original landing (x, y) | Revised landing (x, y) | Elevation |
| --- | --- | --- | ---: |
| 677 | 912.03, 491.67 | unchanged | 12.72 m |
| 2068 | 1675.46, 1459.05 | 1675.46, 1467.12 | 11.12 m |

## Re-audit

- `node scripts/test-all.mjs --jobs 2 interior-ceilings camera-switch interiors plain-interiors storeys-walk parkour` passed all six suites. The new test samples 51 meshes covering all 40 layouts, every repaired room, 19 stair openings, all ladder clearances and both ladder round trips.
- The floors, room-geometry and indoor-jobs scripts passed. Geometry matched across 4,412 upper floors and 301,151 collision boxes. Indoor jobs exercised roof entry and ladder descent on seed 4242.
- TypeScript, the production build, front-end budget and `npm run test:audit` passed. The front end used 1,205 KB of the 1,400 KB budget.
- A temporary Chromium harness rendered the 51 ceiling samples and both landings in the city scene. Looking toward decreasing y showed sky in first person and chase. Overhead retained both roofs. Across 36 sampled roof positions and views, no room opened or supplied camera headroom. Returning to ground level reopened both rooms. City Hall stair, elevator, upper-floor and return states passed in all three views.

The browser checks used SwiftShader at 800 × 450 on Medium with shadows
off. They sampled camera positions separately from server traversal.
A continuous hardware playthrough and frame-rate measurements remain untested.
