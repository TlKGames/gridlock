# Branch 28 · One Larchmont block · #690

December 16, 2026 · Based on TlKGames/gridlock main at `384e0f7`

## Playtest

Use Bayhaven seed 1337. In Larchmont, enter the lane heading south from the north side of block 21, near (270, 96). The first garage is on the left. The second is on the right at the turnaround.

| Home | Property | Lot | Garage center |
|---|---:|---:|---|
| Family Home | 12 | 117 | (298, 125) |
| Bungalow | 2 | 112 | (243, 145) |

Drive a sedan between the painted lines, get out and go around the corner to the garden gate. Walk through the kitchen and out the front. Order to the house with space in your bag and check the front step. Park overnight, save, reopen the room and check the same car. Try the route in chase and top-down views with another player holding the gate open.

## What changed

The block has an eight-meter-wide lane, a flared curb cut and an eleven-meter-radius turnaround. Both attached garages have open vehicle entrances and 2.65 m of overhead clearance. Automatic parking searches, household seeding and random parked-car spawns skip these bays. A manually parked car uses the existing parking registry. The garden gates and rear doors use the shared door simulation. The front step remains the property, courier and delivery reference.

The change runs after original layout generation. New parking bays, rooms and doors follow existing indexes. The two property IDs, vehicle recall pads and street entrances stay in place. Nearby landscaping is trimmed for access. This is one authored pilot on the default seed. Wider generation and neighborhood traffic routing remain for Branch 29.

## Verification

- [Garage block checks](../scripts/garage-block.ts) compare every original property, parking slot and door against the previous layout. A pre-pilot save fixture loads the original owner and VIN. A sedan crosses the lane and both driveways in both directions. Seventy-two vehicle poses check turning clearance. A walker crosses both houses, rear doors, gates and garages. The test checks overheight rejection, overnight parking, ownership and the VIN after reload.
- The default delivery test starts the rover at the curb. The separate full-route run passed with normal dispatch, a daypack and a confirmed purchased item. Run it with `node --import tsx scripts/garage-block.ts --full-route`.
- Driveway fixtures, garage parking, housing, hedges, exterior doors, home delivery, interiors, plain interiors, fence runs and persistence passed alongside the new test. TypeScript, production build and the core, socket and lobby audits passed.
- Headless Chromium compiled the facade shader, found both rear openings, checked bay paint and exercised overhead roof hiding and restoration. The menu audit visited 70 screens at nine sizes. A live two-player session is still outstanding.
- Generated city data matched main byte for byte on seeds 42 and 1340 and on seed 1337 with the pilot disabled.

### Existing failure

The expanded run passed 11 of 12 checks. On seed 1340, [parking-bypass](../scripts/parking-bypass.ts) expects vehicle 1129 to be a minivan with driver 1130 at simulation second 129. Vehicle 1129 was absent on both this branch and a clean checkout of base commit `384e0f7`. The test stops before evaluating the bypass maneuver. The cause remains unresolved. The pilot is inactive on that seed.
