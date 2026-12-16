# Branch 14 · Remote players on an open street

December 15, 2026 · P11-01 · Bayhaven · Base `8565578` (Update 650)

## Reproduction and change

On seed 1337, five observers at (900, 781) watched a sixth player move
west and return. The server excluded players from the extended street
sight check, so the client lost the pedestrian even with a clear view.

| Distance | Base observers receiving the pedestrian | Branch 14 |
| --- | ---: | ---: |
| 189.9 m | 5/5 | 5/5 |
| 190 m | 0/5 | 5/5 |
| 220 m | 0/5 | 5/5 |
| 249 m | 0/5 | 5/5 |
| 250 m | 0/5 | 0/5 |

Approach and retreat agreed. The extended check uses the same exclusive
250 m limit as street traffic. Outside the ordinary 190 m radius, each
observer must have a clear line to the player on every snapshot. The
existing building grid approximates walls and skips the ends of a ray,
so both street endpoints also get an interior check. Previously sent NPCs
keep their existing occlusion behavior. Ordinary interest, visibility
between floors, vehicle occupants and the global player list are unchanged.
Map tracking and HUD direction markers can therefore continue when a
player's body is out of view.

## Transition checks

Five independent client entity stores consumed shared server snapshots.
A blocked observer and an upstairs observer lost the distant actor while
three clear observers retained it. Clearing the view sent a complete row.
The test also covers interiors, a stationary delta, boarding, leaving a
sedan, waypoint tracking, disconnect, rejoining and a late observer.

Two Chromium instances simultaneously replayed two of those observer
streams with the actual world view and HUD, isolating the remote actor
and vehicle. Before the label fix, the first observer had five first-frame
appearances with both a world name and a HUD name. Initializing the world
name to match the camera fixed this. All 46 observer-frame checks passed.
The two views rendered the expected body in 16 and 14 frames respectively.
The top-down tag remained visible after switching cameras. No context
loss or browser crash occurred during this short software WebGL replay.

## Six-player cost

Three local runs per build, 120 warm-up ticks followed by 600 measured
ticks per run, with 300 snapshots per client. The five observers were
spaced 3 m apart on the street and the target moved between 200 and 240 m
from the first. Population settings and the per-tick pedestrian and
vehicle counts matched across all runs.

| Measure | Update 650 | Branch 14 |
| --- | ---: | ---: |
| Snapshot JSON bytes per run, six clients | 9,605,188 | 9,679,228 |
| Median run p95 tick | 7.02 ms | 6.83 ms |
| Median run p99 tick | 8.69 ms | 7.97 ms |
| Worst tick in three runs | 86.14 ms | 49.78 ms |
| Ticks over 33.33 ms | 1/1,800 | 1/1,800 |

Snapshot payload grew 0.77%. The four closest observers each received
687 additional bytes/s, the fifth 596 bytes/s and the moving player
360 bytes/s, rounded. These figures exclude transport overhead. Tick
times varied, and this sample does not establish a speedup.

## Verification

TypeScript, production build, front-end budget, core, socket and lobby
audits passed. All ten targeted suites and the two standalone checks passed.

```sh
node scripts/test-all.mjs --jobs 2 remote-player-visibility walker-visibility snapshot-sharing seen-in-cars nearby-playback multiplayer-motion map-navigation rooms interiors coop
node --import tsx scripts/rejoin.ts
node --import tsx scripts/actor-visibility.ts
```

The browser checks replayed server data locally. A deployed multiplayer
playtest and the 900-second physical GPU overlap check remain unverified.
This environment exposes SwiftShader only.
