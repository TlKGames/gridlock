# Bayhaven driving camera diagnostics · Update 620

December 13, 2026 · Priority 9 from audit 611 · TlKGames main at `6353b25`

**Hardware verification is open.** This environment has Chromium 143 and ANGLE SwiftShader. No physical GPU was exposed. A software trace cannot establish a frame rate on the Acer Nitro or identify a hardware bottleneck. Draw distances, assets and quality presets are unchanged.

## What changed

- The first baseline attempt disconnected during city loading. The route now releases its temporary server connection after the first post-teleport snapshot. Its own recording supplies a complete initial traffic snapshot. The separate stationary draw guard still captures 40 snapshots.
- The old route could force a synchronous pixel read between measured frames. The optional readback now runs during warm-up only. Camera reset, the switch frame and subsequent motion are distinct. Each pose uses the same recorded traffic rows, without blending with the preceding view or extrapolating from browser frame times. This isolates rendering and does not model network interpolation.
- The live performance monitor counts driving at 1 m/s or faster and clears driving history when the preset changes. It keeps the latest 256 moving intervals per view and records switches separately. After 100 samples it also reports the mean of the slowest 1%, rounding the sample count up. With 120 intervals this averages the two longest.
- The route records time inside the client frame call, time until the next animation callback, draw counts, triangles and asynchronous WebGL timer queries. The frame call can include waits on the driver. The query measures elapsed GPU time across submitted commands. These values can overlap and should not be added. Unsupported, overdue or disjoint timing samples stay null.
- Ground tile generation and refinement mark streaming frames. WebGL shader compilation and program linking mark shader frames. These flags can overlap. Steady means neither was observed. The flags cannot capture every asynchronous upload or deferred driver compilation.

## Target laptop run

From the repository root with dependencies installed, run the following command in PowerShell or Command Prompt.

```sh
node --import tsx scripts/perf-guard-draws.ts --camera-audit
```

The command builds the client, creates an isolated server and browser profile and writes a timestamped camera-audit JSON file in the working directory. Set CHROME to a Chrome or Edge executable if needed. Check the renderer name and GPU sample counts before interpreting the results. A dual-GPU laptop may select the integrated adapter.

The default audit uses one seed-1337 recording of the 330 m Crown Center to Market Street drive at 1024 × 768. It repeats noon and 10 PM in top-down, chase and first person three times on each of Low, Medium and High. This yields 54 switches and 6,480 moving samples. Passes share a browser and caches. Compare repeat runs with the first pass separately. The compact follows scripted positions, so the intervals measure rendering cadence rather than real-time driving speed.

## Verification here

The recorder produced a starting keyframe and 120 moving snapshots. A test with simulated WebGL calls ran the complete 54-pass loop, checked all 6,480 frame records, verified cleanup and discarded 66 simulated disjoint moving samples. This tested the collection logic only. The render-streaming tests, TypeScript check, audit suite and production build passed.

Two overlapping browser attempts lost their renderer processes. The isolated High run completed all six passes with eight moving samples per view, eight warm-up frames and a synchronized warm-up. Each timed pass used the revised code. No slowest-1% statistic was calculated for these small samples.

| Clock | View | Switch ms | Moving median ms | Moving max ms | Streaming frames | Shader frames |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Noon | Top-down | 63.5 | 45.3 | 242.5 | 8 | 1 |
| Noon | Chase | 29.5 | 65.3 | 1,615.1 | 8 | 0 |
| Noon | First person | 37.5 | 77.6 | 242.7 | 8 | 0 |
| 10 PM | Top-down | 42.1 | 61.2 | 3,122.7 | 6 | 0 |
| 10 PM | Chase | 21.1 | 45.0 | 177.6 | 1 | 0 |
| 10 PM | First person | 37.0 | 34.1 | 50.1 | 1 | 0 |

Times are wall time inside the frame call. The two longest submissions came on moving frame five of noon chase and moving frame three of nighttime top-down. Both included streaming, but the ground update itself took just 5.9 and 9.2 ms respectively. Neither issued shader compilation or linking calls. Driver waits or deferred work remain possible. Every noon frame included streaming, so this short run provides no steady noon baseline. These figures do not establish a gain or regression relative to the earlier synchronized trace.
