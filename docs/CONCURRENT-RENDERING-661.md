# Bayhaven concurrent rendering re-audit

Base [661](https://github.com/TlKGames/gridlock/commit/e81847a4fc796293c8a4870d80acc4cc0c35b1cf). Two independent Chromium instances, Medium, 640 × 360, SwiftShader, loopback and an in-memory room. This targeted run covers the crash and update gaps from Branch 25. It does not repeat the full 45-minute soak or measure hardware FPS.

## Finding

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
