# Two-client snapshot diagnostics

This probe serves the built client on loopback with an in-memory server. Each Chromium instance has a separate profile. Only one probe should use a given output directory. The browser instrumentation is temporary and never ships in the game.

Use Node 22+, installed dependencies and Python 3.10+ with Playwright and Chromium. Set CHROME to an executable path if needed. From the repository root, run the following commands.

```sh
npm run build
python scripts/visual-replay/concurrent/run.py ../pair --period 40
python scripts/visual-replay/concurrent/analyze.py ../pair
python -m unittest discover -s scripts/visual-replay/concurrent
```

For a desktop diagnosis, add `--visible --width 1280` and keep both windows visible. Check the actual adapter in the output. The default 640 × 360 headless run requests SwiftShader to reproduce the constrained audit. Never use it to estimate hardware FPS.

## Controls

- The first page starts collecting after its loading screen closes. The second joins the same room. The scheduled phase clock starts 15 seconds after both are ready. Negative offsets include the second player's startup. Snapshot timestamps are matched within each client, never between machines.
- `normal` leaves the production queue decision unchanged. `single` defers while a fence is pending, even if there is only one. This diagnostic relies on existing fences. It cannot impose a limit when the game has retired them. `pause-draw` declines graphics submissions at the same queue gate while the early input and connection paths keep running. This suppresses later frame work including HUD updates. It is a control, never a gameplay setting.
- `--route --period 120 --modes single normal` stages six stops per phase in a disposable copy of the server with four light guests on the rural segment and one upstairs. It needs permission to create local directory symlinks. Confirm seed 1337, two browser players and guest counts in the ROUTE rows. The map stays closed. The direct moves test streaming rather than traversal. Reverse phase order on repeats to check cache and startup effects.
- `--trace` captures slow Chromium slices on the first browser only. This adds overhead. The trace uses a circular buffer. Inspect the actual time span before attributing any interval. A missing slice cannot exclude earlier work.

## Interpretation

Each client JSON has samples of simulation time and listener time. Each frame stores start, duration, stage draw count, stage render duration, cumulative renderer duration, fence poll duration, poll count, pending fences, JS heap bytes and page visibility (true means hidden). Durations are in milliseconds. Stage and renderer timings overlap. Network files use DevTools monotonic time. Compare **differences** within each clock. A Network event does not prove when bytes arrived at the network interface.

The analyzer returns one JSON object per client. Phase maxima use adjacent callbacks wholly inside a phase. Check leading and trailing silence, and the separate list of gaps of at least one second, which also covers startup and phase boundaries. Never interpret an empty or partial trace as a passing result. Report context losses, hidden frames and process exits. Draw counts measure calls into the stage, not presented frames.

On Linux, memory.jsonl records wall time, host memory available in KiB, cumulative host OOM kill count and a map of process IDs to RSS in KiB. Match IDs to processes.json. Shared pages can be counted by more than one process. A system-wide counter does not identify a victim. Browser trace slices contain process ID, thread ID, start in ms, duration in ms and name. Zero-duration entries identify threads. For browser process exit diagnostics, enable Playwright's DEBUG=pw:browser and keep stderr locally.

## Canvas diagnostics

Use `--canvas --modes normal --period 40` for the album export reproduction. Run against two clean builds in separate output folders. The hook wraps a small set of canvas methods and timers before navigation. It captures synchronous calls of at least 50 ms, dimensions, start times, durations and call sites. No record means the call did not cross the threshold or did not occur. It does not mean zero duration. Inspect the stack before assigning a source to a 320 × 320 export. The slow list includes time before both clients are ready. The first page cannot observe events before its own listener attaches. Inspect local paths in stack traces before sharing.

For a cache and rendering regression check, run Vite from the repo root and pass its local origin to `python scripts/visual-replay/concurrent/check_covers.py http://127.0.0.1:5173`. This check resolves 24 distinct album requests, verifies first-context options, JPEG dimensions and nonblank decoded pixels, and confirms caching. It measures neither hardware performance nor art fidelity.
