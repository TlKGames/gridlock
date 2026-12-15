# Bayhaven desktop replay

The Branch 00 replay tools run against isolated checkouts with in-memory rooms.

Use a full Git clone with Update 633 in local history, Node 22+, installed dependencies (`npm ci`), and hardware-accelerated Chrome or Edge. Run from the project root. Set CHROME to an executable path if needed. Close other benchmarks and leave each browser in front. The temporary checkouts use the installed node_modules, so reinstall after dependency changes. The reference bundle must still match exactly.

## Branch 03 first visible frame

After `npm run build`, run `python scripts/join-browser.py --opening` with Python Playwright and Chromium installed. Set `CHROME` to the executable if needed. Add `--hardware` for a visible window with adapter verification.

The check pairs fresh starts with same-profile, same-room rejoins at 720p Low and 1080p Medium. It repeats both pairs with Chromium screencasting and discards the images. A mutation observer samples the radar when the loading indicator closes, before the next game frame. Each sample must contain an opaque center and more than 32 colors. Screen capture must produce frames on each recorded visit. Use this check for first-frame content only. Pixel reads and screen capture affect timing.

For the title, delay the city scene download past 12 seconds on a fresh profile. Check that the menu fades in over seasonal artwork, the name field and character controls work, and an invite appears after character creation. Release the download and confirm the city replaces the artwork without resetting the menu. On a returning profile, open the pause menu, resume, then leave and use Continue to return to the same room. Run `node --import tsx scripts/render-streaming.ts` to check the steady, delayed, failed and interrupted opening paths.

## Branch 02 first drive

On Windows, run `scripts/visual-replay/FirstDrive.cmd` on the candidate checkout with the prerequisites above and commit `d9dc684b302a61de9876e1a305fbe874547b254a` available locally. Keep the browser visible on the same GPU and display throughout. The launcher saves the paired ZIP beside the repository.

Both timing runs use normal preset preparation and identical recorded traffic. At 720p the order is Low, Medium, High with noon first. At 1080p the order reverses with 10 PM first. Each fresh profile covers both hours, all three cameras and three rounds. In each index inspect `firstDriveStalls` for first-round moving intervals above 100 ms, and `nightChase37` for the three 1080p High night chase samples. Compare repeat p95, switches, heap samples, preset and setup times, and the first recorded driver frame (`entryMs` under top, before the switch). On a direct join `snapshotObservedMs` is time from navigation to the harness observing player state, not network latency. A missing title reveal is null. Check title startup separately on a normal launch and run Live.cmd to check sustained connections.

After timing, four additional fresh profiles per build record Low and Medium program use. Both sides keep preset preparation enabled so the traces show the remaining entry programs. Ignore timings in `trace-*.json`. For steps 0, 1, 37, 71–75 and 113–117, `programMaterials` pairs each program with its first material in that sample. `links` records draws with compile/link activity even at other steps. IDs are local to each profile. Compare the program keys and material types, and check total shader calls for work outside direct draws. Neither a link request nor software rendering establishes driver stall time.

The control is the shader-warmed Branch 02 build from the latest RTX 3080 replay. In each index, compare `entry` across the same settings. It includes the first driver frame, compile/link request count and elapsed time from navigation through that frame. Check the total to catch delays that shifted into setup. The recorded vehicle replaces a stationary snapshot. This measures a replay transition, not a live door-to-seat animation.

For the 1080p High first-person slowdown, `highWindows` contains noon steps 56–72 and counts intervals above 100 ms at steps 61–67. There are three uninstrumented timing passes plus three passes each in two diagnostic browser profiles per build. Both diagnostics run the full route, one with night first and one with noon first. They retain the usual tile policy. Compare counts, triangles, GPU timers, queue waits and visibility. The diagnostic files also split scene submission, world sync, HUD, tile work and browser scheduling, with main-thread GC overlap when available. In High diagnostic frames, `vehicleMs` and `pedMs` are included in `viewMs`. The `buffers` count covers WebGL buffers created during the frame. GPU time and submission can overlap. A missing timer or interrupted window is inconclusive. Keep diagnostics separate from FPS comparisons.

## Branch 01 live connections and slow frames

On Windows, double-click `scripts/visual-replay/Live.cmd` from the branch checkout. It needs Node 22+, Git, installed project dependencies and accelerated Chrome or Edge. It builds the current commit in a temporary checkout, ignoring uncommitted game edits. Leave each browser visible and let the test control movement. The sibling folder and `Gridlock-live-<timestamp>.zip` contain the results even if a session fails. If Windows tar is unavailable, keep the folder. The cross-platform entry point is `node scripts/visual-replay/run.mjs live` and writes a folder on non-Windows systems.

The first six cases each use a fresh browser profile and a new loopback-only, in-memory server. They start with 720p Medium and cover Low, Medium and High at both 720p and 1080p. A software renderer invalidates the hardware run. Each case checks the requested preset and viewport, one welcome and ready, a W input packet, and movement confirmed by a server snapshot within 20 seconds. After movement, each of three fixed five-second windows needs an advancing server timestamp delivered to the game. The movement snapshot itself does not count. The test also fails on five continuous seconds without a fresh snapshot, even across window boundaries. A disconnect, hidden page during observation or lost WebGL context also fails the check. This exercises a local multiplayer connection with one client. It does not measure internet latency or multi-player load.

Read `index.json` for the live verdict and each case JSON for exact samples. The two arrays pair local times in milliseconds with server timestamps. Match by server timestamp. DevTools transport times start at the first snapshot, whereas game delivery times use the page clock after loading. Compare gaps within each series. Do not subtract their absolute times. The maximum transport gap includes startup. The server log records LIVE_SEND lines with the server’s local send time and simulation stamp, plus any NET and LATE entries. A send call measures when the server handed the message to its socket. It cannot establish when the bytes arrived at the client. The key-to-packet measurement stops at the game's send call.

A separate 720p Medium recorded drive then compares ground canvases with the branch readback hint and with browser defaults. This extra session deliberately closes its socket after capture. It uses a warmup round, then current, default, default, current, with three views at noon and 10 PM per round. Only new 512 × 512 near-ground canvases change. The ZIP includes `tile-profile.json` with per-frame CPU times for scene submission, world sync, HUD, texture work and texture upload. Upload is included in texture work. After-submission time includes browser scheduling and presentation waits. V8 main-thread GC overlap is optional, includes nested slices only once and cannot establish causation. A missing trace is unknown. Compare like-for-like tile counts, GPU timing and long frames before deciding which canvas policy to use. This diagnostic adds overhead and is separate from the standard FPS comparison.

## Branch 01 comparison

On Windows, double-click `scripts/visual-replay/Join.cmd` from the Branch 01 checkout. Use the same prerequisites as above with commit `5ca8a396a1509c2ab4cdbb7184b857082eb53b1d` in local history. This compares the main revision Branch 01 started from with the current commit. The baseline game and route hashes match Update 633. The original `Run.cmd` still targets 633.

Each index includes sampled JavaScript heap bytes by session under `heap` (first, peak and last, sampled every five seconds). These samples exclude native and graphics memory. FPS is moving draws per second calculated from the sum of frame intervals. When the graphics queue is full, the replay keeps the same recorded position until it can draw. The wait contributes to the interval and `deferred` counts skipped callbacks. GPU time excludes the wait. Check `comparison.comparable` before interpreting deltas.

Use the session summaries and pass deltas to separate work submitted from time spent. `meanCalls` and `meanTriangles` cover all render passes per moving frame. `medianSubmissionMs` measures the game frame call. `medianGpuMs` is available only with complete GPU queries. These measurements overlap. `fencedFrames` counts samples with a pending graphics sync after submission. Only `deferred` counts callbacks actually skipped for a full queue. Earlier ZIPs without fence samples omit that metric.

Fresh profiles start on High. Low and Medium exercise a preset switch after startup. In each session, `initialQuality` records the starting preset and `presetMs` measures the synchronous switch. The broader `setupMs` includes that switch, waiting for the snapshot and the initial warmup frames. These are separate from driving intervals. Compare both to see if work moved ahead of the drive. The `shaderFrames` count includes moving frames with compile or link calls. The `shaderStalls` subset also exceeded 100 ms. These counts show coincidence and cannot establish how long the driver spent compiling.

The recorded drive deliberately closes the socket after capture. It cannot measure live input latency or confirm that a player stayed connected. For a standalone alternative to Live.cmd, build with `npm run build` and use Python with Playwright and Chromium installed. The default `python scripts/join-browser.py` runs three software-rendered starts at 720p Low. Add `--matrix` to run one fresh browser at each resolution and preset. Add `--hardware` to use a visible browser and check the adapter. Set CHROME to the browser executable if needed.

```sh
python scripts/join-browser.py --matrix --hardware
```

Keep the window in the foreground. The live check prints the adapter, preset, W keydown time from navigation and time from W keydown to the first outgoing movement packet. It requires movement, one welcome, one ready and advancing snapshots in each of three five-second windows. This is a separate test of the checked-out Branch 01 build. It does not run from the ZIP launcher or measure time to screen presentation.

## One paired run

Double-click `scripts/visual-replay/Run.cmd` on Windows or run

```sh
node scripts/visual-replay/pair.mjs
```

This builds f927592ae5ee9cbbdc2aae797d17e0a16383252c and then the HEAD pinned at launch in separate disposable checkouts. Local edits are flagged and excluded. Servers use loopback and in-memory rooms. Six fresh browser profiles per build cover 720p and 1080p at Low, Medium and High. Keep the sibling Gridlock-replay folder or Windows ZIP. Nothing is uploaded. Logs may contain paths and adapter details.

On the tooling branch expect identical game hashes. For a rendering change, investigate identicalBundle=true before claiming improvement. Verify the candidate SHA in candidate/index.json. The comparison deltas are candidate minus reference in FPS, milliseconds or counts. Negative times mean faster. First means round one in a fresh profile after city setup. Warm combines rounds two and three. Neither resets the driver cache. These are animation callback intervals, not screen presentation times. GPU and submission work overlap. Do not add them.

Each side requires 108 exact passes, 12,960 moving frames and 108 switches. Each pass uses a switch and 120 moving snapshots from seed 1337. The runner compares the downloaded game script with its build and checks the frozen route and replay entity counts at every step. Timings come from the game even if the standalone timer probe fails. Exit 0 means full measurements, 2 means missing GPU timings or a timing interruption, 1 means failure. Partial checkpoints and traces survive a failed session. Inspect raw JSON for null GPU readings. Completion says nothing about visual correctness.

## Separate runs

```sh
node --test scripts/visual-replay/check.test.mjs
node scripts/visual-replay/run.mjs baseline
node scripts/visual-replay/run.mjs candidate FULL_HEAD_SHA BASELINE_DIRECTORY
node scripts/visual-replay/run.mjs stress
```

Use the full SHA from `git rev-parse HEAD` and the folder containing the baseline index. A wrong checkout, changed route, mismatched browser response, different adapter or browser, or changed measurement code invalidates a pair. Keep both builds on the same PC. Retain the original control if a later protocol change requires a new recording.

## Branch 00 closeout

Accepted for desktop replay comparisons on December 15, 2026. The RTX 3080 retest of 633 against 0b53bbb completed 216 passes, 25,920 moving frames and 216 switches with matching game and traffic hashes, no missing GPU timings and no flagged interruptions. This validates the comparison workflow. The first-drive stalls remain open for Branch 02.

**Deferred to Branches 13–14** — investigate the Phase 11 concurrent browser crashes alongside nearby playback and remote-player visibility. The original stress run ended cleanly in all 17 browsers, but background throttling prevented proof of sustained simultaneous rendering. The revised overlap check passed automated tests and still needs a hardware run. This investigation does not block Branches 01–12.

When starting Branch 13, run the stress check below and retain both traces. Review any crashes or missing coverage again during Branch 14. The two replays use independent local rooms. Test live multiplayer separately for player visibility and movement.

## Crash investigation

On Windows run `scripts\visual-replay\Stress.cmd` from the repository root. It saves a sibling ZIP even on a failed test. Keep both windows visible. After one isolated 720p Low control, two browsers replay in separate windows for 16 minutes each. Browser flags reduce background throttling only for these disposable profiles. Stress timing is unsuitable for performance comparisons.

The index reports the number of one-second buckets with at least two visible moving frames in each browser, and the longest consecutive streak. Fewer than 900 shared seconds fails the test. Process uptime alone cannot pass. Each pair uses the same two pages throughout. Passing cannot rule out longer-term leaks.

Match the last .partial checkpoint to the session .log, .ndjson trace and index step. Check free system memory, runner RSS, page heap metrics, context loss, page crashes, socket codes and browser/server exits. A snapshot close after capture is intentional. A browser exit during cleanup is expected. A simultaneous failure alone does not establish a renderer defect. Reproduce separately before changing the game.

## Frame consistency

Compare the 95th and 99th percentile intervals and counts above 25 ms alongside average FPS. Each pass reports total queue wait in milliseconds when captured. This time already contributes to frame intervals. A pending fence alone does not mean a frame was deferred. Compare the same view, quality and resolution between runs.

## Interrupted sessions

Check comparable before interpreting deltas. A complete capture can include a suspended tab. A hidden page during a sample or an interval at least 1,000 ms beyond the larger of submission and GPU time flags the pair for review. This threshold is a diagnostic heuristic. It cannot identify the cause. Each interruption records the session, pass and step (0 means camera switch). All samples remain in raw results and summaries. Look for visibility, focus and lifecycle events in the trace. Repeat with the browser in front before using flagged runs for performance claims.
