# Bayhaven driving frame times · Update 630

December 14, 2026 · Priority 9 from audit 620 · Based on TlKGames main at `df53cdc`

**Physical GPU measurement remains open.** This workspace exposed no physical graphics adapter. Chromium 143 identified ANGLE SwiftShader. Its WebGL timer probe returned a positive value, so timer support by itself would have given false confidence. The hardware audit saved an incomplete report and exited with status 2. No laptop FPS estimate or graphics setting change follows from the software results.

## On the target laptop

From the repository root with dependencies installed, run the following command on this branch.

```sh
npm run audit:camera
```

Chrome or Edge is required. Use `CHROME` to specify a browser executable if needed. If headless Chrome selects a software renderer, try `npm run audit:camera -- --headed` and keep the browser visible. Check the reported adapter name against the GPU you intend to test. A dual-GPU machine can select the integrated adapter. Keep the power mode and background workload consistent across comparisons.

The command builds once and records a seed-1337 compact driving 330 m from Crown Center to Market Street. Each preset uses a fresh browser profile with the same recording. All runs use a 1024 × 768 viewport at device scale 1. The server uses disposable in-memory data. Live saves are untouched.

A timestamped `camera-audit-*.json` is written in the repository root. An existing report at a custom `GUARD_REPORT` path is never overwritten. A completed report requires a recognized unmasked adapter, the same renderer across presets, a valid viewport, every expected pass and positive GPU timings for every switch and moving frame. The JSON includes the recording hash, browser, renderer, raw samples and summaries. A missing or unusable timer leaves hardware verification open. If the audit fails, check the saved failure or issues before interpreting the data.

## Reading the results

- Low, Medium and High each include top-down, chase and first person at noon and 10 PM. Three runs of each combination produce 54 switch frames plus 6,480 moving frames at the default 120 samples.
- The first pass of each combination is separate from repeats two and three. Each preset starts with a fresh profile. City warm-up and previous views within the same preset can populate caches. This is a first traversal after warm-up, not a cold launch of each individual view.
- Each entry in `groups` retains its switch and distributions for all motion, steady, streaming and shader frames. `both` counts overlap. `pooled` compares first-pass motion with 240 repeat samples per combination. The slowest 1% is the mean of the longest two of 120, or three of 240. Groups below 100 valid samples have no tail estimate.
- Frame submission, time from submission start to the next animation callback and asynchronous GPU time can overlap. Do not add them. Streaming flags cover observed ground work. Shader flags cover compilation and link requests. Neither detects every deferred driver operation.

## Checks performed here

The production build, TypeScript, all 10 focused audits and the render-streaming suite passed. The real hardware command captured 121 snapshots including the starting keyframe. It rejected the software adapter before collecting a hardware pass.

A separate end-to-end test substituted a simulated browser and timer for each preset. All three sessions consumed the same recording, hash `d6982796e16d1b5ebe6f10f616e6c33f5e1df08f6d51f72d49d7a36ecfd54419`. The sampler returned all 54 switches and 6,480 moving samples. A second simulated sampler run injected one disjoint, one overdue and one zero result per preset. It retained 6,471 valid moving readings and marked the matrix incomplete. These checks validate collection and reporting only.

### Software route diagnostic

Before changing the benchmark, a separate High run on the branch used `--route --quick --sync-warmup` with eight moving frames per pass. Other checks ran during part of the replay. Latency on this software renderer was highly variable. No physical GPU readings or slowest-1% results were available.

| Time | View | Switch submission ms | Moving median ms | Moving maximum ms | Longest callback interval ms | Streaming / shader frames |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Noon | Top-down | 58.6 | 66.1 | 205.3 | 6,910.6 | 8 / 1 |
| Noon | Chase | 25.5 | 40.7 | 87.9 | 10,192.1 | 8 / 0 |
| Noon | First person | 37.0 | 73.8 | 144.8 | 13,384.3 | 8 / 0 |
| 10 PM | Top-down | 84.3 | 45.4 | 177.5 | 8,620.1 | 8 / 0 |
| 10 PM | Chase | 56.6 | 41.3 | 86.1 | 10,597.7 | 4 / 0 |
| 10 PM | First person | 40.2 | 41.3 | 402.3 | 18,518.7 | 1 / 0 |

The earlier noon chase and nighttime top-down submission peaks did not recur at their original magnitudes. The callback gaps were still very large. Neither observation establishes a rendering improvement. Draw distances, scene assets and quality presets are unchanged.
