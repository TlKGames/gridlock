# Bayhaven audio and camera re-audit · Update 611

December 13, 2026 · Priority 9 from audit 605 · TlKGames/gridlock main at `3b17fb3` · Node 24.24.0 · Chromium 143

## Music van

The original 3 ms deadline was checked between steps. One step could render a whole note with multiple overtones. The first browser trace measured six updates over 12 ms, up to 28.1 ms. The longest renderer garbage collection overlapping an update lasted 1.53 ms. Slow updates moved between tunes. This supports addressing work shared by all songs.

The client now starts a module worker on the first audible request. It transfers one completed loop to the main thread. The client copies samples into Web Audio in blocks of at most 65,536 samples with a 1 ms scheduling budget and starts the source on a subsequent frame. The nearest audible van still decides which buffer plays. The client finishes one request at a time, reuses completed loops and terminates outstanding work on exit. If worker startup or delivery fails, the same renderer advances in blocks of at most 8,192 samples on the main thread. These deadlines are cooperative. The browser can still pause inside an allocation or an individual block.

### Measurements

A minimal Chromium page installed Bayhaven, placed a synthetic van three metres from the listener and called the game's nearest-van lookup once per animation frame. It used a running AudioContext with muted output. Each run encountered the four songs in pack order. Tracing covers the synchronous update through source start, including buffer copies. It excludes worker CPU time, the physical audio output device and simultaneous city rendering. First-play latency measures time to scheduling the source.

Three alternating base and branch runs in fresh browsers covered 12 first plays per version. The graphics check was idle during this comparison. The totals are summed elapsed time inside the main-thread update over all 12 plays.

| Revision | Worst update | Updates >3 ms | Updates >12 ms | Total update time |
| --- | ---: | ---: | ---: | ---: |
| Base | 165.3 ms | 695 | 21 | 4,035.1 ms |
| Update 611 | 11.2 ms | 15 | 0 | 141.6 ms |

| Song | Median first play before | Median first play after |
| --- | ---: | ---: |
| The Entertainer | 895 ms | 260 ms |
| Greensleeves | 2021 ms | 484 ms |
| Sprinkles | 631 ms | 200 ms |
| Cone Zone | 871 ms | 217 ms |

Thirteen renderer garbage collections overlapped baseline updates. The longest of those collections lasted 0.746 ms. None overlapped the revised updates. The worst wall times varied considerably between runs, and scheduling can influence both revisions. The traces show much less main-thread work during first play. They cannot assign every outlier to JavaScript execution. The revised path still exceeded 3 ms on 15 updates.

### Sample integrity and fallback

Every rendered loop matched the original Float32 samples byte for byte, including the seam. The initial attempt to subdivide work put a yield inside the hot sample loop. In a separate Node trace of one render per song, the original recorded five minor collections, that prototype recorded 490 and the final version recorded two. The final renderer keeps sample arithmetic in ordinary functions and carries just the phase and envelope between mixing blocks. These counts describe one trace per version.

All three standalone Node runs passed parsing, bar lengths, bass fit, waveform, levels and loop checks. Two passed the 12 ms elapsed-time guard. In the other run The Entertainer recorded a 35.4 ms step. The cause of that individual pause remains unresolved. This test times the fallback generator in a tight loop. Normal playback runs it on the worker.

Blocking worker creation in Chromium exercised the fallback. A 1 ms synthesis allowance initially delayed Greensleeves by 8.65 seconds. With 2.5 ms for synthesis and a separate frame for copying, first plays took 1.08–3.35 seconds. The slowest fallback update was 7.1 ms. Fifteen exceeded 3 ms and none exceeded 12 ms. A final worker-enabled verification of the same build recorded 233–584 ms to first play and a worst update of 1.7 ms.

TypeScript, the production build, the ten core audit checks, vendor playback, driving, render streaming and front-end size checks passed. The playback regression covers nearest-van changes, cache reuse, failed workers, partial final copies and leaving during synthesis. The complete game suite was outside this focused check.

## Cameras

### Stationary draw budgets

The full check used the unmodified renderer from the branch point. The camera and renderer code is unchanged in this update. Chromium used ANGLE SwiftShader at 1024 × 768 on High, Crown Center (900, 796), noon. The check captured 40 snapshots, warmed up for 90 frames and then 28 per view, and measured ten frames per view. All enforced limits passed. Calls and scene object counts still exceed the project's more ambitious targets.

| View | Median calls / limit | Median triangles / limit | Objects / limit |
| --- | ---: | ---: | ---: |
| Top-down | 526 / 560 | 1.122M / 5.2M | 14,500 / 14,600 |
| Chase | 1,200 / 1,500 | 1.685M / 6.6M | 14,500 / 14,600 |
| First person | 1,150 / 1,500 | 1.671M / 6.6M | 14,500 / 14,600 |

### Moving camera diagnostic

The new route check records driver snapshots in a disposable seed 1337 room. It places a Bolt Compact on the westbound lane beside the Crown Center benchmark, from (900, 781) to (570, 781) in Market Street. Positions are scripted so every view uses the same samples. The replay changes the lighting clock and reuses the same traffic. It resets the vehicle position before measuring each camera switch. The reset and the switch are excluded from the moving sample.

The short pass used eight moving frames and one switch per view per clock setting, after eight warm-up frames. Times below are wall time inside the client frame call in milliseconds. Forced graphics readback followed each sample, outside that time. With eight samples, the nearest-rank p95 is the maximum. The stationary budgets do not apply here.

| Hour | View | Switch | Moving median | Moving p95 | Median calls |
| --- | --- | ---: | ---: | ---: | ---: |
| 12:00 | top | 189.3 | 71.9 | 198.7 | 683 |
| 12:00 | chase | 51.0 | 65.1 | 132.5 | 704 |
| 12:00 | first | 56.1 | 190.2 | 241.0 | 887 |
| 22:00 | top | 169.0 | 48.0 | 56.3 | 731 |
| 22:00 | chase | 34.5 | 71.9 | 520.2 | 743 |
| 22:00 | first | 129.0 | 173.3 | 210.8 | 936 |

The largest moving submission took 520.2 ms in chase at 22:00. Its switch took 34.5 ms. The largest switch was to top-down at noon (189.3 ms). First person had the highest moving median in both passes.

No physical GPU was exposed. The short run uses wide steps between positions, a fixed view order and a shared streaming cache. Frame submission includes browser and graphics queue stalls. Other checks ran during parts of the WebGL runs. The measurements cannot establish a hardware FPS regression or isolate a specific camera defect. No changes were made to camera behavior, graphics settings or budgets.

## Reproduction

Set CHROME to a Chrome or Edge executable if needed. The browser tools use disposable profiles. For the audio comparison, copy the same perf-guard-draws.ts and vendor-trace.ts harness into a separate checkout of the base and alternate the two browser runs.

```bash
node --import tsx scripts/perf-guard-draws.ts --vendor-audio
node --import tsx scripts/perf-guard-draws.ts --vendor-fallback
node --import tsx scripts/vendor-songs.ts
npm run typecheck
npm run test:audit
npm run build
node scripts/test-all.mjs --jobs 1 vendor-playback drive render-streaming front-budget
GUARD_TIMEOUT_MS=1800000 node --import tsx scripts/perf-guard-draws.ts --no-build --snapshot --sync-warmup
GUARD_FRAMES=8 node --import tsx scripts/perf-guard-draws.ts --no-build --route --quick --sync-warmup
```

For a hardware follow-up, use a hardware-accelerated browser and verify the printed renderer. Run the route with GUARD_FRAMES=256 and omit --quick and --sync-warmup. Also repeat in normal play with the performance monitor, collecting at least 256 driver frames per view and several switches in both lighting conditions. Check the first audible van in traffic. The scripted run cannot verify live driving smoothness or speaker output.
