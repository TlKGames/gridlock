# Branch 17 · Property photos and Sellow prices

December 15, 2026 · B5-01 and P9-04 · Bayhaven seed 1337 · Base `3ebb2e6` (Update 653)

## Camera review

The original camera picked one angle even when a neighboring building
stood between it and the property. The new camera checks both sides
and closer positions before rendering. It tests three sightlines with
extra clearance for trim and awnings. A close view uses a wider lens
and aims lower to keep the entrance visible. The zoo and ranches use
the gate on the listed grounds. The airport uses its public entrance.
The server's lot ID still selects the property independently of the map pin.

| Screen | Update 653 | Branch 17 |
| --- | ---: | ---: |
| Listings checked | 280 | 280 |
| Centerline hits another building first | 38 | 0 |
| Camera starts inside another building | 24 | 0 |
| Real portrait rows with price overflow | 2 | 0 |

The original flags matched the Phase 5 list exactly. Building boxes are a
screening tool. They can include empty space and miss trees and awnings.
The visual review covered all 38 flagged keys and 13 others, including
the ranches, Departures Bar and Lantern Square Bookkeeping. The zoo
photo shows the Bayhaven Zoo sign and gate. Apartment `home:2390`
shows the front door and windows above the striped awning on lot 2013.

Framing kept the usual lens on 229 listings and widened it on 51.
In 840 warm local measurements the median camera selection took
0.07 ms and the 95th percentile took 0.10 ms. These timings exclude
ground preparation, rendering and JPEG encoding. Candidate checks
require no additional renders.

## Phone and purchase

A temporary Chromium harness checked the 280 real rows and one
unbroken name with a $999,999,999 asking price. At 1024 × 768,
1280 × 720 and 1920 × 1080, portrait and landscape each had zero
overflowing rows. Clicking the nine-digit price selected the correct
listing in all six runs.

The price buttons for the zoo, Whitmore Court apartment, Departures Bar
and Lantern Square Bookkeeping opened the expected records. Photos
matched the selected keys and “Take me there” returned the exact server
coordinates. A local purchase of the zoo retained lot 97, the cached
photo and waypoint and showed the buyer as owner.

## Regression checks

- `node scripts/test-all.mjs --jobs 2 sellow-frontage sellow-occupancy sellow-credits sellow-rent render-streaming exterior-doorways` passed all six suites, including Branch 16's doorway checks.
- `node --import tsx scripts/sellow.ts` and `node --import tsx scripts/sellow-deals.ts` passed.
- TypeScript, production build, front-end budget and core audit passed.

Captures used Chromium with SwiftShader on Medium with shadows off.
The remaining 229 listings received geometry checks only. Physical
GPU performance and other generated markets were outside this audit.
