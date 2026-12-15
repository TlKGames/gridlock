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
