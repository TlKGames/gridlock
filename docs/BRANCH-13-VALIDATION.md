# Branch 13 · Nearby traffic after a rendering pause

December 15, 2026 · P11-03 · Bayhaven · Base `5549339` (Update 649)

## Reproduction

At 15 m/s, an 800 ms pause plus the next 60 Hz frame spans 816.7 ms.
Snapshots continued at 15 Hz. Update 649 moved ordinary traffic 12.25 m
but moved nearby traffic 16.44 m and froze it for four frames. The nearby
clock reconstructed its prior timestamp by subtracting only 100 ms from
a clock that had advanced through the whole pause.

The store now keeps the previous playback time before advancing. On the
first long frame it carries the vehicle's existing lead forward, reducing
it if packets have stopped. Subsequent slow frames can still change lead
as a vehicle approaches or leaves. After more than 100 ms of vehicle
motion, placement uses the sampled pose directly. That avoids both a
second advance and a correction based on stale velocity during turns or
braking. The contact query and the renderer still share the same pose.

## Controlled re-audit

The Phase 11 report summarized the cases without providing a runnable
matrix. The regression test reconstructs nine conditions across ordinary,
nearby and distance-changing playback, repeats them on a bend, then adds
four conditions for each path and geometry. All 78 combinations passed,
along with stopping during the gap and acquiring and releasing the lead
at a sustained 8 fps. The regression test fails on the base version.

| Straight traffic at 15 m/s | Ordinary step | Nearby step | Nearby slow frames |
| --- | ---: | ---: | ---: |
| 250 ms rendering pause | 4.000 m | 4.000 m | 0 |
| 800 ms rendering pause | 12.250 m | 12.250 m | 0 |
| 800 ms pause plus 750 ms packet hold | 11.825 m | 11.825 m | 0 |
| 576.1 ms first-drive interval | 8.642 m | 8.642 m | 0 |
| 575.2 ms first-drive interval | 8.628 m | 8.628 m | 0 |

A slow frame advances less than 10% of expected travel. No backward
correction occurred. Through the 800 ms turn the nearby chord measured
12.227 m versus 12.212 m at ordinary playback time. The 2 cm tolerance
allows for different positions along the sampled curve. Straight samples
used a 1 mm tolerance.

A delivery outage can still exhaust the 320 ms glide. When a 1.2 s hold
outlasted an 800 ms pause, both paths had 23 slow frames. This change
does not remove network outages, rendering stalls or server overruns.

## Multiplayer checks

A six-player local room on seed 1337 supplied 600 server ticks with two
drivers and four other participants. The two client builds replayed the
same 300 snapshots per driver with two injected pauses. Both retained the
other car and matched its collision box in all 2,274 sampled views. The
server produced 9,856,316 bytes of snapshot JSON across the six players.
Server ticks measured 10.83 ms p95, 16.33 ms p99 and 41.99 ms maximum.
This shared input controls for traffic differences. It gives no evidence
of a server speedup.

Two independent Chromium instances also joined the same local room with
four additional simulated participants. Both builds ran two keyboard
drives with the normal population settings. In the candidate, all 112
remote collision-box comparisons matched position and angle exactly
(98 on the control). Software rendering severely limited input delivery.
The independent runs received approximately 90 vs 70 kB/s per browser
of application messages, with different populations, positions and
durations. These are not comparable bandwidth measurements. In the
candidate's six-player interval 47 of 1,511 server ticks exceeded 33.33 ms
and p99 was 74.27 ms under concurrent software rendering.

Two more drives used scripted westbound motion in a temporary local
server fixture with two rendered clients and four simulated participants.
Across both views and both drives, the observed remote car covered
169–223 m per observation window. All 113 sampled remote contact boxes
matched the corresponding vehicle pose. The fixture used the production
client and was excluded from the branch.

## Coverage and limits

TypeScript, production build, front-end budget, core, socket and lobby
audits passed. The six targeted tests, passenger smoothness and 17 visual
replay harness checks passed.

```sh
node scripts/test-all.mjs --jobs 2 nearby-playback multiplayer-motion netcode snapshot-sharing seen-in-cars collision-chain
node --import tsx scripts/passenger-smooth.ts
node --test scripts/visual-replay/*.test.mjs
```

The stress runner stopped at the isolated hardware check on SwiftShader.
No paired hardware traces were generated. The 900-second overlap check
and the full Branch 02 first-drive GPU matrix remain open. Injecting the
recorded intervals verifies playback recovery only. No WAN or deployed
room was tested. The separate 190 m visibility cutoff belongs to Branch 14.
