# Branch 29 · Neighborhood garages · #691

December 16, 2026 · Bayhaven · Based on TlKGames/gridlock main at 3f0c0e55

## Where to drive

Start a **new** game on seed 1337. Turn south into Eastfield at (2046, 99) and try the garage behind property #6. Other entrances include Larchmont at (270, 99) and Willow Heights at (150, 592). Park inside the stripes, walk through the gate and enter the back door. Check that a delivery still goes to the original front steps.

## Layout and compatibility

The generator selects opposing rows of deep suburban houses with a shared rear boundary and a clear entrance from the north. It excludes service sites, alleys, bridge entrances, tight corners and blocks without turning clearance. Both sides must qualify. The 8 m access lane ends in an 11 m radius turnaround. Only the entrance connects to the through street. The local end cannot become a shortcut for ordinary traffic.

New rooms use layout 2. Each enclosed yard has a swinging gate and three breakaway timber sections using the existing collision, damage, repair and replication rules. Old saves without a layout tag reopen on layout 1, retaining the [Larchmont pilot](GARAGES-690-AUDIT.md) where applicable. The server saves the version and sends it at join. The menu preview, gameplay scene and distant ground must agree on both seed and layout.

## Re-audit

| Seed | Courts | Garage homes | Service runs |
| --- | ---: | ---: | ---: |
| 1337 | 7 | 26 | 21 |
| 42 | 7 | 31 | 21 |
| 99 | 8 | 33 | 24 |
| 1340 | 8 | 35 | 24 |
| Total | 30 | 125 | 90 |

- Compared serialized legacy lots, properties, services, trees, obstacles, parking, interiors, doors, nodes and segments against the base checkout. SHA-256 matched on all four seeds.
- [Suburban layout checks](../scripts/suburban-layouts.ts) compared front addresses and through routes, swept each bay with a sedan hull and walked through each rear door and gate. Ambulances, fire engines and tow trucks checked both sides of the lane and 72 turning positions per model per court. Real driving controls took each model from the street to the bulb and back to the entrance. Early runs exposed tow steering and ambulance exit problems. The revised controls passed all 90 runs.
- Bought an Eastfield home, parked a registered sedan, tested a vault and struck a timber section. Reopening restored ownership, the parked VIN, the broken section and the court geometry. The older save fixture kept layout 1 through a second load.
- Chromium checked all 26 rear openings, roof visibility changes and painted bays on seed 1337, plus 78 timber sections with five mesh parts each. The menu walk checked 68 screens at each of nine sizes.
- Production build, TypeScript and the project audit passed.
- Across 15 targeted suites, 14 passed including the isolated heavy-tow rerun. The stalled curb departure in heavy-tow passed initially, failed once during the combined rerun and passed again alone. Its intermittent cause remains unresolved.

## Remaining checks

The parking-bypass replay on seed 1340 expects minivan 1129 with driver 1130 around second 129. The identical assertion failed on unmodified main and this branch. The replay remains enabled. Live multiplayer traffic, simultaneous arrivals and loaded roadside pickups inside occupied courts still need a playtest.
