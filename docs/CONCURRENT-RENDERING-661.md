# Bayhaven concurrent rendering re-audit

Base [661](https://github.com/TlKGames/gridlock/commit/e81847a4fc796293c8a4870d80acc4cc0c35b1cf). Two independent Chromium instances, Medium, 640 × 360, SwiftShader, loopback and an in-memory room. This targeted run covers the crash and update gaps from Branch 25. It does not repeat the full 45-minute soak or measure hardware FPS.

## Latest pass on renderer memory and map closure

**The problem followed the client opening the map.** On [7042d2f](https://github.com/TlKGames/gridlock/commit/7042d2fa0b1724ab46914e8e98d4be06bce03af4), switching the map from host to observer moved the large RSS increase and the multi-second gaps to the observer. The non-map host stayed below 197 ms between callbacks during that replay. The underlying renderer exits in the earlier stress runs remain consistent with memory exhaustion.

### What changed

The automatic pointer lock at join can fail without a user gesture. After an idle client opened the map, closing it requested capture again, even when that client had never owned a lock. In the headless replay that request succeeded. Chromium then delivered pointer movement despite the absence of mouse input. In one single-client diagnostic, renderer RSS climbed from 1,095 MiB at map close to 1,932 MiB 30 seconds later. A neutral F8 press without the map and a separate map test with lock denied both stayed below 1,130 MiB with no measured gap over 500 ms.

[Input.syncPointer](../src/client/game/input.ts) now remembers whether the map or phone actually released the game's lock. If so, normal mouse look resumes when the overlay closes in first person or chase view. Otherwise the existing canvas click can request capture. No mouse sensitivity, graphics queue, population or network setting changed. This avoids the unsolicited capture observed in the replay. It does not bound memory for every case of intentional pointer lock.

### Three-minute replay results

[Per-client measurements](POINTER-RETEST-661.csv) include six stops, two clients, guest churn, map open and close at +44 and +74 seconds, and 12 screenshot checks per completed run. The table uses the renderer process in the probe's half-second memory samples. The earlier section used a separately timed sampler, which gives slightly different peaks. Gap comparisons below cover only the joint phase. The CSV also includes join time separately.

| Client opening map | Renderer peak MiB | Longest update gap | Intervals ≥ 1 s |
| --- | ---: | ---: | ---: |
| Host before | 2,436 | 2,518 ms | 3 |
| Host after | 1,112 | 212 ms | 0 |
| Observer before | 2,146 | 2,303 ms | 5 |
| Observer after, with calendar workers | 1,153 | 357 ms | 0 |

Both updated runs used the same production bundle, game-tuvjQ1Hb.js, with no network or quality setting changes. The other client received F8 when the map toggled. Both runs finished without a target crash, new OOM kill or WebGL context loss. The observer repeat overlapped calendar workers from +81 s for 36 seconds. The largest joint gap on either client was 361 ms, with 356 ms between the corresponding server sends. Neither client acquired pointer lock during the idle replay. Both still rendered with SwiftShader, so these are delivery intervals, not desktop FPS.

**Limits.** Join time still had a 1,124 ms gap in the first repeat and a 1,545 ms gap in the second. These occurred before the map opened, overlapping game frames for 1,098 and 1,494 ms respectively. The original three simultaneous background suites were not rerun together. Running a second full Chromium trace while both clients were active led to two more OOM kills during diagnosis, so the two final repeats used checkpoint metrics without full tracing. The swapped baseline had the host traced, and the updated observer repeat included workers. This limits precise effect-size comparisons.

### Verification

A blank canvas without game code also received 1,142 pointer events in about 32 seconds after capture, with zero nonzero movement deltas. The browser can generate this traffic without the game. That short control did not reproduce the full game's memory peak. The result is specific to this headless environment and does not demonstrate a hardware driver leak.

The [browser test](../scripts/visual-replay/concurrent/check_pointer.py) passed for initial denial, overlay closure without capture, explicit click, restoring an existing lock and switching to top view. Production build, typecheck, test:audit, 17 replay tests, four analyzer tests, 11 targeted suites and calendar workers passed. The [probe guide](../scripts/visual-replay/concurrent/README.md) documents the new controls. The earlier investigation follows for comparison.

## Follow-up on HUD, ground and renderer exits

Base for this pass was [1612d66](https://github.com/TlKGames/gridlock/commit/1612d66e039a9b414e0e73bb36a829f62eff0375), with the jukebox change already present. See the [per-client retest data](CONCURRENT-RENDERING-RETEST-661.csv). The earlier measurements below remain as the initial investigation.

### What caused the crash in the replay

Both renderer processes were killed under memory pressure. This is strong evidence for the original incident, whose exit reason was never logged. The host had 9.7 GiB of RAM and no swap. Two separate SwiftShader browsers shared a room. The replay restored the original 30-second stops, map toggles, both screenshots per stop and guest load. Three tests started concurrently at +81 seconds, covering calendar persistence, calendar workers and durable transfers.

| Observation | Host player | Observer |
| --- | ---: | ---: |
| Peak sampled renderer RSS | 1,509 MiB | 1,129 MiB |
| Peak sampled software GPU process RSS | 1,108 MiB | 1,050 MiB |
| Last sample with renderer present | +90.3 s | +102.0 s |
| First sample with OOM counter increment | +90.9 s | +102.5 s |
| Chromium target event | killed, code 9 | killed, code 9 |

Each renderer disappeared as the Linux oom_kill counter increased, first from one to two and then to three. Chromium delivered the events at +91.6 and +102.2 seconds. The second event occurred during cleanup. The monitor sampled every half second. Shared memory makes RSS values non-additive. The earlier suite lacked exact process timings, so this recreates its failure window with the three neighboring checks. The replay ended before the fourth checkpoint. It is excluded from complete-run timing comparisons.

### HUD and ground

- The starter HUD now reuses a 144 × 72 transparent PNG generated by the existing Bayhaven renderer. The fast path requires matching ID, dimensions, model and no fitted parts. Other loadouts retain runtime generation. This avoids the starter's synchronous WebGL export, measured at 10.1 and 13.6 seconds in the previous stationary run. Those durations do not translate directly into join-time savings.
- A trace put 1,638 ms in a graphics readback during the ground overlay. The destination and grain already requested CPU backing. The relief and curb stencil sources now do too. This keeps the same paint operations, tile resolution and filtering. The two changes were measured together, so the individual contributions to update timing are unknown.
- In the 40-second stationary repeat, both clients received 600 snapshots each. Including join, intervals of at least one second fell from four to zero. The maximum dropped from 2,397 to 144 ms. Scene draw counts remained 17 and 16. SwiftShader remains very slow at drawing frames.

### Scheduling and host map

A second attempt retained both simultaneous clients and ran the three background tests in one lane. All 12 checkpoint screenshots succeeded. Calendar workers and persistence passed. Near +179 s during durable transfers, the host renderer was killed again (code 9, OOM count 3 → 4). Peak sampled renderer RSS was 2,183 MiB on the host versus 1,089 MiB on the observer. This run also lacks a complete client trace.

The host alone opened the map. Its RSS rose after closing the map. The next build requested CPU backing for the visible map to match its CPU-baked source. The map experiment overlapped only calendar workers with the two browsers and deferred persistence and transfers until browser shutdown. This changes two factors. A clean result cannot establish the map as the cause or rule out a leak. Keep the heavy checks separate from browser replays on this machine.

Both clients completed the map experiment with 2,697 snapshots and 106 draws each. There was one 1,335 ms host gap, with a 1,286 ms browser task, 75 ms send spacing and no slow ground or sleeve call. Host renderer RSS still reached 1,999 MiB compared with 1,161 MiB for the observer, while sampled JavaScript heaps peaked at 491 and 509 MiB respectively. The extra host memory is not explained by a larger sampled JS heap. I removed the experimental map hint because its benefit was unclear.

### Final build

With the map hint removed, I tried a Chromium trace while calendar workers ran. The host target again reported killed, code 9 at +103.8 s. The OOM counter rose from four to five, with the host renderer at a sampled peak of 1,897 MiB. The trace could not complete. This is a failed stress run. The [replay guide](../scripts/visual-replay/concurrent/README.md) now places **all three** heavy checks after browser shutdown.

The final two-client run without competing checks completed all six stops and all 12 screenshots. The OOM count stayed at five. Both clients observed 2,699 snapshots and no WebGL context loss. No monitored 512 × 512 fill, 144 × 72 HUD export or 320 × 320 cover export hit the 50 ms threshold.

| Final 180-second isolated run | Host | Observer |
| --- | ---: | ---: |
| Renderer peak RSS | 2,447 MiB | 1,146 MiB |
| Sampled JS heap peak including join | 513 MiB | 517 MiB |
| Scene draws | 102 | 104 |
| Longest listener gap | 2,518 ms | 236 ms |
| Listener intervals ≥ 1 second | 3 | 0 |

The three host gaps began at +97.9, +100.4 and +128.4 seconds. Sends were 64, 68 and 68 ms apart. Browser tasks overlapped for 2,500, 1,987 and 2,206 ms respectively. The longest overlap with a measured game frame was only 54 ms. The remaining stalls are unresolved. The map experiment differs in load, so its lower peak does not isolate map cost. A useful next test would alternate the map between clients with native allocation tracing on a host with more headroom. These tests cannot establish desktop GPU behavior.

### Follow-up regression checks

- The production build, typecheck, audit command, 17 replay tests, four analyzer tests, ten targeted suites and Sellow photo test passed. Calendar workers passed during the map experiment. Calendar persistence and durable transfers both passed after browser shutdown. Coverage included inventory, HUD layout, snow, map navigation, streaming, playback, snapshot sharing, visibility and front-end size.
- The browser decoded the cached PNG with opaque and transparent pixels, verified a stable URL, and rejected attempts to create a WebGL context during the starter lookup.
- A local seed-1337 comparison sampled seven ground tiles at 8, 4 and 1 pixels per meter. Six tiles were byte-identical at each resolution. A farmland tile had minor raster differences with mean absolute RGBA channel deltas of 0.12, 0.17 and 0.47 on a 0–255 scale. Peak channel delta was 25. No resolution change. The test exercised four curb stencil source contexts separately.

## Initial finding

The jukebox catalogue schedules sleeve generation even with the menu closed. In [covers.ts](../src/client/hud/jukebox/covers.ts), the browser can spend seconds inside the call to toBlob before returning to JavaScript, even though the JPEG callback runs asynchronously. A Chromium trace showed about 7.46 seconds in RasterImplementation::ReadbackImagePixels under a timer during a 7.53-second gap. A separate canvas probe identified the sleeve export call site. While the main thread waited for graphics work, the game could not process incoming updates.

The change requests CPU-friendly backing via willReadFrequently on first use of the offscreen 320 × 320 sleeves and shared 128 × 128 grain tile. Browser implementation determines the backing. Live rendering, JPEG settings, population, networking and frame queue policy are unchanged.

## Matched stationary runs

Each observation starts at that client's listener attachment and includes the second join and a 40-second joint phase. Startup lengths vary. Counts combine both clients and are descriptive, not normalized rates.

| Observation | 661 | Cover change |
| --- | ---: | ---: |
| Sleeve export calls taking at least 50 ms to return | 46 | 0 |
| Listener intervals ≥ 1 s | 25 | 4 |
| Listener intervals ≥ 5 s | 7 | 0 |
| Longest listener interval | 9,495 ms | 2,397 ms |

All seven intervals ≥ 5 seconds overlapped a sleeve export for over 98% of the interval. Four started before the joint phase. The matching server sends were 57–67 ms apart. The largest overlap was 9,444 ms. Remaining candidate stalls included slow 512 × 512 ground tile fills and a long scene render.

## Controls and crash investigation

- In an independent baseline run, client B waited 6,211 ms between callbacks. A 6,152 ms main-thread task overlapped the gap. The server sent those snapshots 67 ms apart. Limiting submissions to one pending frame still allowed a 2,743 ms gap. With scene submissions paused the maximum was 134 ms, and after warming up the normal queue stayed within 161 ms. Cache and ordering complicate that comparison.
- The baseline two-pass route completed with calendar workers active for about 38 seconds during the second pass. Minimum available host memory was 2,945 MiB. Peak renderer RSS was about 1.1 GiB per browser, with comparable software GPU process RSS. Shared pages prevent simple addition.
- No browser crash or WebGL context loss reproduced. The host OOM kill counter already read one before testing and stayed there. Without the earlier process exit reason or kernel record, the original crash remains unexplained. The worker overlap only approximates the earlier load. Repeating with the full concurrent workload and capturing process exits and memory limits is the next crash check.

## Candidate route

Both browsers completed the 120-second route with no detected context loss or new OOM kill. The route moved both players through six stops with changing weather, four lightweight joins in the rural section and one on an upper floor. Minimum host memory available was 2,381 MiB. Headless Chromium used a disabled GPU watchdog, so this does not clear normal watchdog behavior or physical GPU drivers.

| Joint phase | A | B |
| --- | ---: | ---: |
| Snapshots received | 1,800 | 1,800 |
| Scene draws | 70 | 70 |
| Longest listener interval | 588 ms | 2,266 ms |
| Server send spacing for that pair | 63 ms | 78 ms |
| Intervals ≥ 1 s | 0 | 1 |

At +49.59 seconds, the 2,266 ms gap included a 2,165 ms fillRect on a 512 × 512 ground tile. This is the next in-game stall to isolate. Before the listener attached, HUD.prepareIcons also spent 11.0 and 14.1 seconds respectively in a 144 × 72 toDataURL call. Investigate those startup exports separately. No sleeve export crossed 50 ms in this replay. The change does not establish smooth rendering or compliance with a 33 ms tick target.

## Evidence and reproduction

[Intervals of at least one second](CONCURRENT-RENDERING-661.csv) include join time. Negative starts precede the joint phase. Overlap columns report the largest individual overlap in each category and may coincide. The server timestamp measures send invocation. DevTools timestamps can reflect browser scheduling delays and cannot establish packet arrival at the socket.

Follow the [probe guide](../scripts/visual-replay/concurrent/README.md). For the stationary comparison, keep the scripts present and build each version of covers.ts separately. Use fresh directories. The cityScene bundle names were cityScene-DT6rz2GS.js and cityScene-DYFhT1uR.js respectively. The trace adds overhead and the route is a separate stress check.

```sh
python scripts/visual-replay/concurrent/run.py ../stationary --canvas --period 40 --modes normal
python scripts/visual-replay/concurrent/run.py ../route --canvas --trace --route --period 120 --modes normal
python scripts/visual-replay/concurrent/analyze.py ../stationary
python scripts/visual-replay/concurrent/analyze.py ../route
```

## Regression checks

Build, typecheck, jukebox suite, test:audit, 17 visual replay tests, four analyzer tests and 11 targeted suites passed. Targeted coverage included nearby playback, remote visibility, render and vehicle streaming, snapshot sharing, netcode, multiplayer motion, map navigation, interior ceilings, holiday months and frontend budget. The separate browser check decoded 24 unique nonblank 320 × 320 JPEGs, with stable cached URLs and one shared grain tile.
