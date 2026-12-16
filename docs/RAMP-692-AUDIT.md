# Branch 30 · The Saltmarsh jump · #692

December 16, 2026 · Bayhaven · Based on TlKGames/gridlock main at 5d02f393

## Try it

Take a **Regent Sedan** to the striped ramp inside Saltmarsh Motor Speedway. On seed 1337 the crest is near **(2479, 1677)**. Start about 70 m west or east of it, line up with the arrows and accelerate straight over the center. Cross above 32 mph. Repeat at low speed and on the grass alongside. Try chase and first person, and have a friend watch from beside the landing area.

The practice ramp is 2 m tall with a 10 m run on either side. Both directions work. At 14 m/s along the ramp or faster, crossing the central crest gives the sedan upward speed proportional to approach speed. Other vehicles can use the surface but keep their existing handling. Curbs, bridge humps, loading docks, other vehicle classes and monster truck tuning belong to Branch 31.

## What the replay measured

[The regression script](../scripts/ramp-physics.ts) drives the server and prediction code with the same inputs. It delays both clients’ snapshots by 100 ms at 15 snapshots per second. The observer is compared against the recorded server position at the observer’s playback time, since the interpolation buffer intentionally runs behind the server.

| Check | Result |
| --- | --- |
| Driver prediction through landing | 0 m maximum position difference |
| Observer in motion | 0.121 m maximum position difference at matched playback times |
| First grounded observer frame | 0.185 m from the server touchdown, down from 1.23 m before the interpolation fix |
| First-person and chase camera rise | 3.94 m in each settled view |
| Hard landing | One damage event, 3.19 HP lost |
| Gentle landing and fast level pass | No HP lost |
| Chromium run from rest | 41 airborne ticks, 3.38 m peak clearance, one landing |

Vertical speed and height above the surface are separate. The shared simulation preserves horizontal velocity and yaw rate in flight and applies gravity at 9.81 m/s². A hard landing uses downward speed at contact, with the server applying damage once above 8 m/s. Grounded vehicles keep their regular snapshot shape. During flight the driver gets full vertical speed for input replay. Observers get a short extra value to finish the descent between snapshots.

The checks cover both directions, low speed, a bus, gravity, retained spin, steering and braking in midair, the projected shadow and clearance from all three racing courses. Chromium rendered the ramp, car and shadow with WebGL. The front-end layout check visited 69 screens at each of nine sizes.

The final run passed all 14 targeted suites, TypeScript, the production build and the project audit. Reproduce the targeted run with `node scripts/test-all.mjs ramp-physics drive multiplayer-motion vehicle-chase collision-chain speedway prison snowmobile burnout trailer-weight race-classes determinism snapshot-sharing netcode --jobs 3`.

## Compatibility and limits

The historical Speedway comparison failed on unchanged main because it generated garage courts in a period before they existed. The historical map helper now excludes that later addition on both sides. The Speedway and prison comparisons both passed. On seeds 1337, 42, 99 and 1340, hashes of current blocks, garage courts, lots, properties, services, trees, obstacles, parking, interiors, doors and road graphs matched main.

The latency run uses automated local playback. Live multiplayer with separate players, packet loss and a busy room remains unverified.
