# Bayhaven night shifts · Branch 23 · #685

December 16, 2026 · Based on TlKGames/gridlock main at `0582722`

## Playtest

On seed 1337, try Driftwood Ave near 1st St in Old Quarter after 9 PM. For a corner with a Sixty Block Kings connection, try Bayview Pkwy near Seawall Pkwy in The Pits. Actual attendance depends on whether the assigned resident is available.

1. Pull up alone in a stopped car within seven meters. Honk once for a quote. A second honk between half a second and eight seconds later accepts it.
2. Drive at least 25 meters away. Park off the road with no other pedestrians or occupied vehicles within 12 meters. Stay still for three seconds. Only the driver sees a short fade. No encounter is depicted.
3. Check that the driver pays $60 once, recovers up to 20 health without exceeding maximum health, and the passenger exits. An undercover sting instead gives one wanted star without a charge or recovery.
4. Try leaving the car or crossing 5 AM during a ride. The seat should clear without a charge. Follow the resident back into their ordinary routine.

## Implementation choices

Bayhaven assigns up to two sidewalk posts per eligible commercial, projects, barrio or docks district. The roster uses adult census residents below retirement age with known ages. Existing second jobs, service or counter duties, and conflicting shifts or commutes exclude a candidate. The night assignment and most recent completed shift are saved separately from ordinary employment. Midnight belongs to the previous evening’s shift. A stopped session never resumes a pending charge.

Offscreen posts reserve the resident from ordinary ambient spawning. The game checks nearby posts four times per second during the shift, using the resident pool to prevent duplicate bodies. Vacancies draw from a list prepared when the room loads. No new citywide scan runs each night.

The pack sets the hours, fee, recovery, 12% chance of a sting per corner per night and 60% chance of a local connection on eligible faction turf. Without a contract faction, the worker is independent. A nearby affiliated minder reacts if a player hurts the worker. Stings use an alert and the existing wanted system. There is no new undercover character model, dedicated motel strip or separate street robbery mechanic.

## Re-audit

All 22 suites passed, along with type checking, the audit checks and production build. The save comparison matched 8,220 residents, 3,852 households and 1,552 vehicles. The 30-second replay matched under CPU load.

- The first driver fixture set a client display mode on the server. Corrected the server check to use the actual driver and seat, and tested the horn through player input with a naturally seated driver.
- A Market Street location was 38 meters from the nearest road. Placement now retries when a road is missing, blocked, an alley or a bridge. Five seeded rooms (1337, 1338, 4242, 7, 10717) each assigned 16 adults. All 80 posts passed the curb and sightline checks. The rooms had 4, 4, 6, 5 and 4 affiliated posts respectively.
- Tested duplicate prevention, unloading and returning, midnight, independent posts, insufficient cash, a pedestrian and an occupied car interrupting privacy, motion resetting the timer, one payment, capped recovery, a forced sting, minder response, driver exit and cancellation at dawn.
- Reopened the save and compared assignments and completion markers. Advanced actual room ticks across midnight and dawn with an observer nearby. The same resident returned to civilian duty. Primary jobs, side jobs, professions and stored appearances were unchanged.
- Headless Chromium verified the driver overlay reached opaque black, ignored pointer input and removed itself. All 76 front-end screens fit at nine viewport sizes. No live multiplayer session was run.

## Repeat the checks

```sh
npm run typecheck
npm run test:audit
npm run build
node scripts/test-all.mjs district-shifts service-shifts npc-life conversations gang-territories resident-health census housing migration persistence rooms save-off-tick npc-commute npc-walking npc-interactions npc-allies family-life wardrobe-fit input-budget vehicle-access resident-indexes determinism --jobs 3
```
