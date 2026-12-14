# Bayhaven music van loading · Update 619

December 13, 2026 · Priority 8 from audit 611 · TlKGames main at `0cbc8b7`

## Finding

With Worker creation blocked, one of 1,189 baseline updates took 14.5 ms during synthesis of The Entertainer. No renderer GC overlapped it. Audit 611 had seen five updates over 12 ms on different tunes. The traces identify the stage but cannot separate CPU execution from time the OS suspended the thread.

The old loop checked elapsed time after each 8,192-sample step. A separate Node experiment rounded the clock down to 16 ms intervals starting at the first request. That let a single update run for 16.1–20.8 ms. This demonstrates a weakness in the deadline check. The browser traces do not establish clock rounding as the cause of those particular spikes.

## Changes

Synthesis now checks time every 2,048 samples or sooner. Each slice stops after 64 steps or a 1.5 ms target, whichever comes first. The mixer wraps its index at the end of the loop instead of taking a remainder for every sample. Keeping the original 2.5 ms foreground budget with smaller steps alone still produced a 16 ms outlier in an intermediate trial.

One extra slice can run when the browser reports at least 2 ms of idle time. The frame update still makes progress without idle callbacks, though loading can then take longer. Disposal cancels queued work. Only a frame update can start playback. The same rounded-clock experiment now took 1.7–3.2 ms on the first request.

## Cold browser comparison

Three fresh Chromium 143 processes per version and path, each playing all four tunes once in an isolated page. The probe measures time to schedule playback with muted output. Each phase column gives the longest whole update in that phase in milliseconds. Worker time here covers main-thread setup and polling. Idle callbacks count separately in both threshold columns. No measured span overlapped renderer GC.

| Version and path | First play (ms) | Frame synthesis | Idle synthesis | Audio copy | Worker | Schedule | Over 3 ms | Over 12 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Main fallback | 950–3,000 | 14.5 | — | 1.6 | — | 0.3 | 11 | 1 |
| 619 fallback | 817–2,669 | 2.9 | 5.8 | 6.3 | — | 0.7 | 3 | 0 |
| Main worker | 184–584 | — | — | 4.7 | 0.8 | 0.4 | 1 | 0 |
| 619 worker | 167–500 | — | — | 1.5 | 0.5 | 0.3 | 0 | 0 |

The revised fallback had 1,046 updates and 984 idle callbacks. Its worst spans by run were 2.8, 6.3 and 5.8 ms. The worker path had 215 updates. A busy city can provide less idle time than this probe. These trials cannot guarantee a maximum on other hardware or measure audible output.

| Median time to schedule (ms) | Main fallback | 619 fallback | Main worker | 619 worker |
| --- | ---: | ---: | ---: | ---: |
| The Entertainer | 1,564 | 1,296 | 280 | 252 |
| Greensleeves | 2,883 | 2,617 | 583 | 467 |
| Sprinkles | 984 | 867 | 200 | 167 |
| Cone Zone | 1,050 | 967 | 200 | 184 |

## Verification

Each browser pass also loaded one van, left earshot for a frame and switched to another van during loading. Only the requested song started. All six revised passes compared the four Web Audio loops against the rendered samples after timing. A separate Node comparison found all four rendered loops byte-identical to main.

Repeat each browser command three times with CHROME set to the browser executable.

```sh
node --import tsx scripts/perf-guard-draws.ts --vendor-audio
node --import tsx scripts/perf-guard-draws.ts --vendor-fallback
node --import tsx scripts/vendor-playback.ts
node --import tsx scripts/vendor-songs.ts
```
