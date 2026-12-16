# Branch 31 · Bayhaven jumps · #693

December 16, 2026 · Based on TlKGames/gridlock main at 26a7d905

## Playtest on seed 1337

- Start with the striped Saltmarsh ramp near (2479, 1677). Compare the same approach in the Regent Sedan and Earthshaker.
- At Swiftbox Fulfillment, drive east along the concrete loading platform toward its striped lip at (1466, 550). The long side follows the warehouse. On north–south sites, drive south.
- Cross the bridge centered near (965, 1271) in either direction. A sedan needs about 43 mph at the crown. Then follow the river under the deck by boat.
- Approach a full-height curb diagonally at speed. Repeat through a driveway cut and parallel to the curb. Only the angled hit on the raised section should launch.

## Measured clearance

Peak meters above the surface in the [shared physics replay](../scripts/launch-surfaces.ts). Each vehicle began the ramp, dock and bridge runs at 23 m/s. The curb approach used 22 m/s along the curb and 10 m/s toward it.

| Vehicle | Saltmarsh | Swiftbox | Bridge | Curb |
| --- | ---: | ---: | ---: | ---: |
| Streetbike | 3.14 | 1.42 | 0.76 | 0.21 |
| Regent Sedan | 2.86 | 1.37 | 0.64 | 0.16 |
| Box Truck | 2.54 | 1.32 | 0.51 | 0.12 |
| Earthshaker | 4.02 | 1.58 | 1.13 | 0.38 |

Each of the 16 cases had one touchdown. The server and client collision worlds agreed each tick. Thirty alternating passes with one sedan ended at zero clearance with no residual vertical speed or sideways drift. The loading dock also passed all 32 runs on seeds 1, 42, 99, 555, 1234, 1337, 1340 and 2026.

## Re-audit

- Corrected a brief negative clearance when a tick crossed the vertical curb face. The simulation now launches from the upper surface. No launch occurred in 4,043 lowered-cut samples or 39,291 parallel road samples.
- The river deck, markings and parapets follow a 1.65 m crown. A speedboat passed beneath it. Chromium rendered eight dock and bridge jumps with projected shadows and checked the deck geometry against the shared height function.
- The loading platform follows Swiftbox yards with at least 100 m of warehouse frontage and 19 m of yard depth. The new launch rules exclude trailers, tractors, recovery rigs and vehicles over 8 m long. Snowmobiles retain their snowbank handling.
- All 17 targeted suites passed, including driving, snowmobile, collision chain, trailer backing and weight, boat bridge views, multiplayer motion, network reconciliation, delivery and determinism. Separate pavement and bridge rail checks passed. TypeScript, the production build and the project audit passed.
- The menu walk passed on 65 screens at each of nine sizes. A separate Saltmarsh replay used 100 ms of simulated snapshot latency with throttle during the approach. Prediction matched the server for all four vehicles. At matching playback times the maximum observer position error was 0.131 m. The largest difference between first grounded frames occurred on the Earthshaker, which appeared to touch down 0.66 m early, within one simulation tick. First-person and chase cameras rose together for each vehicle.

These checks used local replay and automated browser rendering. Live multiplayer playtesting with separate machines and variable network conditions remains open.
