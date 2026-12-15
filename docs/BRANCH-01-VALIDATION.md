# Bayhaven Branch 01 validation · December 15, 2026

Keep the branch open. The join changes let players reach movement in circumstances where main dropped the connection. The software renderer still stalls after joining. These measurements cannot establish RTX 3080 performance.

The final candidate reached movement in all nine starts. All three 720p runs passed the hold. At 1080p only the Low repeat passed, giving one pass in six attempts. The longest measured gap between draw starts was 13.93 seconds.

## Live joins

Compared main `5ca8a396` with the Branch 01 changes on top of `c0f7d4a1`. The candidate production game bundle has SHA-256 `e951158352a407759f6d5e6d60889e3f1949452b2a54263445129892c0fda216`. Each run used a fresh local in-memory server, a new Chromium profile, SwiftShader and an on-foot start. Tests ran one at a time. All six main sockets were terminated by the server before movement, so main has no comparable gameplay FPS or input timing.

A pass requires movement and newer snapshot timestamps in each of three consecutive five-second windows without a disconnect. Missing a window fails the test even if the server keeps sending. The candidate also has to send ready exactly once and receive one welcome. The first 720p Low run used the previous build, so the table uses its replacement on the final build.

| View | Preset | Ready (s) | W event (s) | Moved (s) | Input (ms) | Hold | Draws/s | Longest gap (ms) | JS heap (MiB) |
|---|---|---:|---:|---:|---:|---|---:|---:|---:|
| 720p | Low | 35.69 | 35.63 | 44.71 | 6254 | Pass | 0.53 | 7066 | 497 |
| 720p | Medium | 43.26 | 43.25 | 61.94 | 13761 | Pass | 0.4 | 13933 | 527 |
| 720p | High | 33.98 | 33.91 | 42.23 | 8006 | Pass | 0.93 | 8194 | 468 |
| 1080p | Low | 35.76 | 35.75 | 44.26 | 8078 | Fail | — | 8248 | 497 |
| 1080p | Medium | 32.76 | 32.75 | 35.3 | 2285 | Fail | — | 5128 | 497 |
| 1080p | High | 37.98 | 37.98 | 48.59 | 10226 | Fail | — | 10456 | 497 |
| 1080p repeat | Low | 34.27 | 42.43 | 45.87 | 3 | Pass | 0.53 | 8443 | 527 |
| 1080p repeat | Medium | 37.83 | 37.83 | 44.03 | 3 | Fail | — | 9745 | 497 |
| 1080p repeat | High | 39.21 | 39.21 | 47.15 | 26 | Fail | — | 9624 | 527 |

Ready and movement use the test driver clock from the start of navigation. W event uses the page clock from navigation. Small differences between those clocks are expected. Input is browser W keydown to the first outgoing movement packet. It excludes the time before the browser delivers the key event and the time until movement appears on screen. Draw rate counts completed scene submissions during the 15-second hold. Failed holds have no full-window rate. The longest gap is between observed scene draw starts across the run and excludes any unfinished stall. Heap is the highest rounded browser JS heap sample at draw completion. It excludes graphics and native memory. Short samples cannot establish leak behavior.

The 1080p Low repeat illustrates why both timings matter. The browser saw W about eight seconds after ready. Sending the packet then took only 3 ms. The larger delay includes any automation and browser scheduling delays.

## Startup findings

The hotbar's synchronous PNG export blocked for 5,006 ms after the first city draw in the earlier 720p Low run. On-foot joins now prepare the initial inventory icons before warming the city shaders. In the final 720p Low run the export took 1,262 ms before the first city draw. The earlier 720p Low input took 1,538 ms, so the single before and after runs should not be used to claim an overall input speedup.

On 1080p Medium a program log query took 1,077 ms and a shader log query took 580 ms during one draw. No measured flush, fence creation or client wait exceeded 250 ms in the first 1080p runs. That leaves the longest gaps unexplained. The server continued sending during missed windows. The observations alone cannot distinguish browser scheduling, queued graphics work and delayed delivery to the test observer.

## Other checks

- Production build, typecheck, audit suite, rendering and replay tests passed.
- The six-seat WebSocket audit passed delayed and stale heartbeat handling, cleanup, takeover, resume and seat reuse. The healthy and delayed connections each received 1,405 snapshots.
- Rejoin and remembered-world tests passed. Leave and Continue were checked at the connection and state level. A full visible menu walkthrough remains unverified.

## Hardware follow-up

Use [the paired replay instructions](../scripts/visual-replay/README.md) on an accelerated Windows desktop. Run `scripts\visual-replay\Join.cmd` from an updated Branch 01 checkout with dependencies installed. The main build matched the Branch 00 reference game and 121-snapshot route hashes. The replay now waits for a free graphics slot before consuming each traffic sample and includes the wait in frame intervals. Review the ZIP for the expected adapter, comparable runs, frame rates, interval tails, deferred draws and heap samples.

The paired drive closes its socket. Separately run `npm run build` and `python scripts/join-browser.py --matrix --hardware` with Python Playwright and Chromium installed to check live input and snapshot delivery. Verify reconnect and Leave → Continue in the UI before merging. First-drive changes remain outside Branch 01.

## Follow-up after the RTX 3080 replay

The supplied Windows replay compared main `5ca8a396` with Branch 01 `20a1ccf3` on the same RTX 3080, browser, display configuration and recording. Both builds had 12,960 moving frames, 108 camera changes, complete GPU timing coverage and no visibility interruptions. This was one paired run. It predates the changes below.

| Measurement | Main | Previous Branch 01 |
|---|---:|---:|
| Moving frames over 100 ms | 21 | 19 |
| Longest moving interval | 707.5 ms | 677.6 ms |
| Repeat-drive FPS across all sessions | 54.73 | 52.39 |
| Repeat-drive frames over 33.3 ms | 6 | 17 |

Every candidate moving frame with a shader compile or link call also exceeded 100 ms. All 19 occurred on the first noon drive at Low or Medium. None recorded a deferred callback. The worst was chase sample 73 at 1080p Medium. First-person followed the other views, so its clean run cannot establish what would happen if it went first.

### What changed

The replay boots on High and applies the requested preset after startup. Three includes the shadow type and enabled flag in program selection. Low disables shadows, Medium uses PCF and High uses soft PCF. Previously a change invalidated materials without preparing hidden variants for the new setting. Changing Medium back to High could also skip invalidation.

Preset changes now start compilation for the new shadow settings, including offscreen city objects and materials used for moving wheels, the vehicle outline and snow tracks. Materials with the same single known program share a representative. The initial texture upload stays in startup. The queue stops issuing fences after 32 consecutive clear submissions and resumes protection on a frame of at least 50 ms. If two fences stay pending for five seconds, the queue now releases the oldest fence for one recovery draw and continues polling. Previously the timeout permanently turned off the guard. Population, draw distances, graphics presets and the join protocol are unchanged.

### Local check of the new build

Shader diagnostic build SHA-256 `54ea8a617e47191f38b3ee07f14198614a21c1ae280ea60008d345f27ac9958d`. A Chromium diagnostic used the 121 recorded snapshots at 1280 × 720, noon, with a fresh High start followed by a preset switch. It tracked new Three program IDs with WebGL draw calls suppressed. This exercised material selection, culling and compilation without rasterizing the scene. It used 12 settling frames and one stationary first-person sample before top-down, chase and first-person traversals. Initial setup and the stationary sample still create programs.

| Preset | Previous switch | Revised switch | Previous new programs in motion | Revised new programs in motion |
|---|---:|---:|---:|---:|
| Low | 5.8 ms | 126.7 ms | 7 | 0 |
| Medium | 4.0 ms | 221.0 ms | 8 | 0 |

Each count covers 360 moving frames across the three camera views. On the previous build, newly encountered programs included overhead cutaways and seasonal foliage near top-down samples 113–117 and chase samples 71–75. A browser crashed in a concurrent Medium comparison. The previous build and final candidate both completed the separate runs used for Medium here.

Those switch durations are single software measurements. They illustrate a cost of preparing variants ahead of the drive. The hardware replay now reports preset and setup time separately from driving intervals, plus moving frames with shader calls and how many exceeded 100 ms. Reprocessing the original ZIP through those counters reproduced 21 and 19 shader-associated stalls.

The outstanding hardware check is to run `scripts\visual-replay\Join.cmd` on the same RTX 3080. Compare setup time, first-drive shader events, frame interval tails, camera switches and sustained FPS against main. The local test cannot verify a GPU speedup or prove that moving compilation prevented every driver stall.

### Live check after queue recovery changes

The preliminary shader build used the browser's default canvas policy for the HUD. With rendering enabled, two saved Low starts missed a live window and one Medium start passed. Restoring the existing HUD canvas settings produced one Low pass and one failure. Those settings remain as they were on Branch 01. The final build also retains graphics queue protection after a five-second timeout. Neither change alters the shader selection code tested above.

Final game bundle SHA-256 `ba2a8b30dab906bef766a8565b9b25e288d9ab0f5dc04e808fdca804cc824e7b`. Production build, typecheck, audit suite, rendering tests and both replay test configurations passed. The queue test covers idle retirement, reactivation, timeout recovery, failed waits and resource cleanup.

On the final build, fresh Chromium SwiftShader sessions at 720p reached movement in all three cases. Both Low starts passed the 15-second live check (784 and 689 snapshots since welcome). Medium missed a five-second window despite the queue guard remaining active. In the second Low start, W keydown to movement packet still took 6.28 seconds. These are limited software results. Keep the branch open pending a hardware replay and live checks.

## Sustained driving pass

The RTX 3080 replay of main `5ca8a39` and Branch 01 `ba28e79` covered 12,960 moving frames per build across 720p and 1080p. Frames over 100 ms fell from 22 to zero and the worst interval fell from 459.1 to 43.9 ms. The 8,640 repeat-drive frames per build exposed a separate throughput problem. Combined FPS fell from 63.50 to 59.80 (5.8%), with chase falling from 63.92 to 59.52 and first person from 57.54 to 54.24. Measured queue waits totaled only 16.8 ms on the branch across those repeats. Explicit waits alone cannot account for the difference.

This pass skips matrix traversal below the fixed city root and tests groups of static instances against each camera and the active sun before individual object tests. Expensive opaque street props use 32 m visibility ranges within their original 160 m streaming tiles. Population, detail distances and graphics presets stay the same. A GPU that completes one frame while keeping another in flight can now retire sync checks after 32 polls with progress. A 50 ms frame reactivates protection. The new replay summary includes draw calls, triangles, submission and GPU timing, and frames with outstanding fences where available.

### Local comparison with ba28e79

Production game bundle SHA-256 `f497d165661cc9315825f7f0c42e8c7bc6d22001f7f6dbfc3fa8e81ebf3c5112`. Sequential Chromium runs used the same 121 recorded snapshots at 720p noon, High then Low then Medium. Each preset had 12 settling frames and two drives through top-down, chase and first person, with 120 moving frames per view. The test checked the recorded population at every sample and used a fixed 60 Hz game clock. WebGL draws and clears were suppressed. These measurements cover CPU work and geometry submitted by Three, excluding rasterization, startup and preset changes. One run per build cannot establish a hardware FPS gain.

| Repeat drive | Median CPU ms, prior → revised | 95th percentile CPU ms | Mean triangles, change | Frames above 33 ms |
|---|---:|---:|---:|---:|
| All | 23.40 → 21.60 | 35.6 → 34.6 | -6.6% | 77 → 67 |
| Low | 19.10 → 18.55 | 29.8 → 32.0 | -6.9% | 11 → 15 |
| Medium | 24.00 → 23.10 | 35.6 → 37.3 | -6.5% | 21 → 27 |
| High | 26.65 → 23.20 | 38.5 → 34.6 | -6.5% | 45 → 25 |
| Top-down | 21.50 → 18.45 | 31.1 → 28.0 | -6.4% | 14 → 3 |
| Chase | 23.50 → 21.10 | 35.8 → 32.1 | -7.3% | 27 → 15 |
| First person | 25.55 → 25.60 | 36.5 → 41.6 | -6.1% | 36 → 49 |

The preset and view rows break down the same 1,080 second-drive frames per build. Median matrix work fell from 3.5 to 2.7 ms. Mean calls rose slightly from 829.3 to 831.7. Neither build linked any new programs across 2,160 moving samples. Both still had two pending fences at each repeat sample in this software test. The regression test separately models a steadily advancing GPU and verifies 33 fences over 160 submissions with reactivation after a 55 ms frame.

High, chase and top-down saw fewer slow CPU frames. Low, Medium and first person saw more. In first person the median shadow pass rose from 3.0 to 3.7 ms even though the renderer submitted 6.1% fewer triangles.

### First-person follow-up

A second comparison ran the revised build first, then the prior build, with three drives per preset in first person only. Across the 720 repeat frames per build, median CPU time fell from 30.0 to 25.7 ms and the 95th percentile fell from 47.1 to 40.3 ms. Frames over 33 ms fell from 272 to 116 (Low 44 → 20, Medium 116 → 59, High 112 → 37). The prior build was considerably slower here than in the mixed-camera run. Both test order and camera history changed. The 6.4% reduction in submitted triangles was consistent with the mixed-camera test, but the first-person timing result was not.

### Live rendering and release status

With actual rasterization enabled, fresh Chromium SwiftShader starts at 720p both reached movement. Low moved at 40.02 s and passed all three five-second windows, with 764 snapshots since welcome. Medium moved at 43.03 s but missed a window. The server logged update gaps of 6.60 s on Low and 6.74 s on Medium near startup. These single software runs show the join risk remains. No live High or 1080p retest was performed in this pass.

Production build, typecheck, audit suite, rendering and streaming checks, rejoin and last-world checks, and both replay test configurations passed. The revised analyzer also accepted the prior paired hardware ZIP.

Keep Branch 01 open. Run `scripts\visual-replay\Join.cmd` on the RTX 3080 to compare this build with pinned main. Check first-person and chase repeat FPS, 95th percentile intervals, frames over 100 ms, GPU timing and fence counts. A live join is a separate check because recorded traffic cannot establish connection continuity.

## First-person GPU pass

### Hardware baseline before these changes

The December 15 paired RTX 3080 capture compared pinned main `5ca8a39` with `ca764f4`. Both builds passed the adapter, traffic, population, bundle and interruption checks. Each recorded 12,960 moving frames. Main had 21 intervals over 100 ms and a 663 ms maximum. Branch 01 had none and peaked at 43.4 ms.

| Repeat drives (8,640 frames each) | Main | ca764f4 |
|---|---:|---:|
| Combined FPS | 66.13 | 68.06 |
| First-person FPS | 59.76 | 59.17 |
| Median first-person GPU time | 14.03 ms | 14.89 ms |
| 95th percentile interval, all views | 20.1 ms | 20.9 ms |
| Intervals above 25 ms | 14 | 114 |
| Intervals above 33 ms | 2 | 0 |

All 268.6 ms of explicit queue waiting in the repeat drives occurred in first person. Of that, 257.1 ms occurred on 1080p Low. Only 7 of the 114 intervals above 25 ms were on that preset. First-person GPU time also rose on samples without pending fences. Queue checks alone cannot account for the timing changes.

### Changes and local verification

The driver or passenger's opaque cabin and body now write depth before the sky and streets, so the GPU can reject covered fragments. This uses existing draws. Leaving the seat view restores normal order. Transparent glass and dedicated vessel ordering remain separate. The sky shader skips twilight and night calculations when their weights are zero, using the same program across time changes.

After eight fast frames (25 ms or less) and at least eight polls with GPU progress, the queue can retire its probes early. Slower or untimed runs keep the 32-progress fallback. A full queue resets both counters and a 50 ms frame reactivates protection. A steady one-frame backlog issued 9 fences in 160 simulated submissions, down from 33. The tests also exercise full queues, recovery, a mid-streak slowdown and cleanup.

An offline model replayed the four 1080p Low first-person repeat passes with one frame in flight, a probe on each switch and the recorded deferred samples marked blocked. Including switches, the old policy issued 484 fences and encountered 59 blocked samples. The revised policy issued 91 and encountered 12. The model holds past timing fixed and cannot predict actual queue depth, latency or FPS after changing synchronization.

Production game bundle SHA-256 `52ccb68487fdf581ee9a890344edf968cd2b7dddd6d686777c56607d40369730`. An instrumented Chromium SwiftShader run drew the recorded vehicle from its seat at 640 × 360 at route positions 0, 61 and 120 (noon, 10 PM and 6 PM respectively). Each comparison rendered the same scene state twice. Low toggled the early cabin order. Medium compared both the old order and original sky shader against both changes together. All six RGB comparisons matched exactly. Opaque cabin parts covered 91,392 of 230,400 pixels (39.7%) in each view. This measures potential depth rejection, not a percentage GPU saving. The Medium run confirmed the normal order returned on switching to chase. The samples exercised daylight and night glow. The twilight weight was zero at these times.

Production build, typecheck, audit suite, rendering, rejoin, last-world and both replay tests passed. The new analyzer accepted the paired hardware capture and now reports total queue wait, 99th percentile intervals and counts above 25 ms per pass.

### Live checks and remaining validation

One fresh 720p SwiftShader session per preset reached movement. Low passed all three five-second windows (779 snapshots since welcome) but the first movement packet took 6.53 s after keydown. Medium reached movement at 45.53 s and missed a live window. Startup update gaps reached 6.65 s on Low and 7.17 s on Medium. The live join issue remains open.

Run `scripts\visual-replay\Join.cmd` on the same RTX 3080 for a paired hardware check. Compare first-person GPU timing, 1080p Low queue waits, counts above 25 ms, and the worst moving frames against the baseline above. Check live startup separately. No new hardware FPS measurement is available for this revision.

## Final diagnostic pass on 353fd58

### Repeat-drive frame analysis

The latest Windows capture paired clean builds of pinned main and Branch 01 on the same RTX 3080 with matching recorded traffic. Across 8,640 repeat-drive frames per build, 110 branch intervals exceeded 25 ms versus 29 on main. The five one-based route positions below repeated 72 times each across views, presets, resolutions, times of day and rounds. Every one of those 360 samples per build streamed ground detail.

| Route position | Main above 25 ms | Branch above 25 ms | Median main ground ms | Median branch ground ms |
|---|---:|---:|---:|---:|
| 11 | 1 | 18 | 1.70 | 5.90 |
| 34 | 9 | 44 | 2.50 | 7.15 |
| 57 | 3 | 17 | 2.30 | 6.60 |
| 81 | 0 | 8 | 1.80 | 6.15 |
| 104 | 1 | 8 | 2.60 | 6.80 |
| Five positions combined | 14 | 95 | 2.10 | 6.50 |
| Other 8,280 frames | 15 | 15 | 0.00 | 0.00 |

All 81 additional slow frames were concentrated at those crossings. Across them, branch median CPU submission rose from 17.8 to 21.5 ms and median GPU time fell from 14.65 to 9.04 ms. The median interval increased from 18.65 to 23.0 ms. On the rest of the route the branch median interval improved from 15.2 to 14.2 ms. None of the 110 slow branch frames waited on the explicit GPU queue. All 360 branch crossing updates exceeded 3 ms, versus 21 on main. Ground checks its 3 ms budget between generator steps, so an individual paint or texture upload can carry an update past that budget.

One candidate is the near-ground canvas readback hint introduced in c0f7d4a. A nearby tile goes to WebGL as a texture. The far-ground worker separately reads pixels and needs its own policy. The replay did not measure GC or separate near-tile painting from texture upload, so attributing these stalls to either one would be premature. No production code or synchronization policy changed in this pass.

### New evidence from Live.cmd

Run the launcher described in the [benchmark instructions](../scripts/visual-replay/README.md). It checks live local connections first. A separate 720p Medium replay alternates the two near-tile policies in one build with the usual camera views and traffic. Inspect upload time inside texture work, other CPU stages, time after submission, main-thread GC overlap and GPU cost. Look for work shifting from CPU to GPU. Recheck the full hardware matrix before adopting a canvas change.

A reduced local smoke test ran 600 first-person samples on Chromium SwiftShader with WebGL draws suppressed. None of the 26 repeat-drive streaming samples overlapped a recorded main-thread V8 GC slice. The default canvas policy showed large outliers on this software path. The synthetic run validates the instrumentation only. It cannot identify the best RTX canvas policy or exclude GC on Windows.

### Live socket timing

One preliminary 720p Medium software run had 113, 85 and 70 fresh updates in the three five-second windows, yet a 5.44 s silence crossed a window boundary. Live.cmd now checks continuous silence as well as those fixed windows. It also logs the local server's WebSocket send calls for comparison against Chrome's transport events and delivery to the game.

The final Medium SwiftShader smoke test reached movement, stayed connected and received 0, 133 and 56 fresh updates across the three windows. For the pair of consecutive snapshots surrounding the first gap, the server called send 72.01 ms apart. Chrome reported them 8,692 ms apart and the game handled them 8,692.6 ms apart. The second long gap measured 63.01 ms between sends versus 3,436.1 ms between game callbacks. This rules out a multi-second pause between those server send calls. It does not distinguish socket buffering, browser scheduling or graphics stalls. DevTools timestamps are not packet captures. The hardware gate correctly rejected SwiftShader.

All 12 tests passed with each replay configuration. The Windows batch launcher and Windows ZIP creation remain unverified on this Linux host. Use the returned hardware ZIP to evaluate the six live cases and the separate canvas comparison before making gameplay changes.
