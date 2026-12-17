# Bayhaven integrated terrain and water audit

December 17, 2026 · Branch 714 · Base `b4b66e4`

**The 33 ms server target remains open.** Across 10,800 ticks, 75 exceeded 33 ms (0.69%). The first pass peaked at 402.25 ms during storm onset on seed 1337. That condition reached 101.69 ms on repeat. The worst repeat was 164.95 ms at night. Timing varies between runs, and these measurements show no causal link between storm water and the longest stalls.

**Fixed in 714.** Rapid camera cycling no longer brings up the pause menu during the marina replay. All 12 final browser cases completed without a context loss or an unexpected menu. See [before and after](#rapid-camera-change).

## Server measurements

Each pair shows the first run / re-audit. Each run used a fresh Node 24 process, three connected observers, the default terrain and the full census of 8,220 residents on seed 1337 or 7,882 on seed 42. Each condition covers 450 consecutive accelerated room ticks with snapshots built and serialized. The sink counts packets locally. There is no database or external network latency in the tick times. The browser and server timing jobs ran separately.

The clock jumps between noon, midnight and 6 PM. Weather starts clear, builds into a storm, reaches peak surge, falls to low tide and clears. Water alone advances between plateaus. The low-tide storm retains some inland flooding. The capture includes startup and scheduled save work. A forced collection between conditions measures retained JS heap outside the tick timers. The sampled heap peak uses one sample per simulated second. These short runs cannot rule out long-session growth.

[Raw server rows, every late tick and client measurements](audit/714/results.json) include the largest elapsed phase within each late tick. That phase can include scheduling delays and overlapping garbage collection. The first run on 1337 predates the extra per-thread CPU counter. All passes include GC timing.

| Seed | Condition | p95 ms | p99 ms | Worst ms | Over 33 ms | Largest phase on worst tick |
|---|---|---:|---:|---:|---:|---|
| 1337 | day | 10.02 / 9.88 | 17.77 / 17.65 | 171.42 / 106.21 | 3 / 3 | Snapshots / Snapshots |
| 1337 | night | 18.88 / 12.98 | 29.98 / 18.54 | 335.99 / 164.95 | 4 / 2 | NPC AI / NPC AI |
| 1337 | onset | 19.27 / 14.67 | 26.47 / 29.34 | 402.25 / 101.69 | 3 / 4 | NPC AI / NPC AI |
| 1337 | peak | 15.68 / 12.79 | 28.33 / 26.69 | 248.72 / 124.63 | 3 / 3 | Collisions / NPC AI |
| 1337 | ebb | 17.12 / 15.05 | 24.16 / 26.73 | 142.41 / 138.85 | 2 / 3 | NPC AI / NPC AI |
| 1337 | return | 18.35 / 12.38 | 30.82 / 19.5 | 148.77 / 121.03 | 3 / 2 | Snapshots / Movement and transit |
| 42 | day | 11.87 / 9.63 | 20.9 / 20.18 | 151.91 / 72.41 | 2 / 2 | NPC AI / Movement and transit |
| 42 | night | 17.14 / 12.97 | 38.77 / 16.46 | 154.98 / 114.25 | 6 / 2 | Player inputs and doorways / NPC AI |
| 42 | onset | 18.21 / 17.01 | 27.29 / 29.01 | 147.96 / 125.03 | 4 / 4 | Movement and transit / Snapshots |
| 42 | peak | 16.68 / 17.42 | 28.89 / 34.77 | 158.49 / 154.23 | 3 / 5 | Collisions / NPC AI |
| 42 | ebb | 19.71 / 17.75 | 32.38 / 37.69 | 161.49 / 141.2 | 4 / 5 | NPC AI / NPC AI |
| 42 | return | 16.74 / 15.98 | 22.05 / 23.95 | 136 / 126.83 | 2 / 1 | NPC AI / NPC AI |

### Where to investigate next

NPC AI was the largest phase on 39 late ticks, followed by movement and transit on 13 and snapshots on nine. The four longest stalls all spent 275–372 ms in NPC AI with no observed GC overlap. Prioritize tracing those AI operations with per-agent timings. Six late ticks overlapped more than 1 ms of collection. The largest overlap was 137.16 ms of a 161.49 ms tick on seed 42 during ebb. A save capture and a save encoding each led one late tick.

Each observer received 1,350 serialized snapshots per run. Peak road closures reached 210 on seed 1337 and 230 on seed 42. Low tide left 65 and 81 closures, respectively. Clearing the storm reopened every road. Eight reload checks matched the clock, resident count, water state and closure count at peak and after drainage. Save payloads ranged from 2.39 to 2.51 MB.

Sampled heap peaked at 291 MiB. Retained heap grew as the room populated, reached 195–200 MiB at ebb and ended at 192–196 MiB. Reload checks ran after timing so the restored world would not inflate the live heap sample.

## Browser replay

| Seed | Scene | View | First draw ms | Median interval ms | JS heap MiB |
|---|---|---|---:|---:|---:|
| 1337 | day | top | 5128 | 1574 | 474 |
| 1337 | low | chase | 1968 | 1550 | 481 |
| 1337 | night | first | 3786 | 3012 | 484 |
| 1337 | storm | chase | 2848 | 3711 | 478 |
| 1337 | ebb | top | 2618 | 1189 | 491 |
| 1337 | return | first | 742 | 965 | 492 |
| 42 | day | top | 5137 | 1459 | 508 |
| 42 | low | chase | 1313 | 1428 | 524 |
| 42 | night | first | 1063 | 5725 | 506 |
| 42 | storm | chase | 3989 | 4398 | 491 |
| 42 | ebb | top | 3666 | 1825 | 493 |
| 42 | return | first | 1307 | 1462 | 494 |

The production client ran at Low in Chromium 158 with ANGLE SwiftShader. Each row samples five distinct draws from a live local session at South Bank marina. First draw includes the wait after selecting the view. The median uses the final three draw intervals. The two seeds used different resolutions, so these rows cannot isolate a resolution effect. The multi-second waits and snapshot gaps on this software renderer make these smoke checks unsuitable for estimating PC GPU frame rates. Heap samples exclude native and graphics allocations.

Seed 1337 ran at 1280×720 and seed 42 at 1920×1080. Each sequence went from noon high water to evening low water, midnight, a midday storm, falling floodwater and clear weather. The 1080p low-water shot caught the transition toward chase. The storm shot checks the chase view again. Separate camera tests tracked the player through 72 switch sequences and checked 152,040 boat camera positions near bridges.

### Rapid camera change

Chase → overhead → first person could open the pause menu. The game requested a mouse release on entering overhead view. When Chromium delivered the unlock event, the game already wanted mouse look again and treated it as Esc. Input now tracks deliberate releases and requests mouse look again if needed. The input regression failed on the original code and passed after the change, including a separate external unlock that opened the menu once.

| Before the fix | After the fix |
|---|---|
| ![Menu obscuring the nighttime marina](audit/714/1337-before.jpg) | ![Nighttime marina in first person](audit/714/1337-night.jpg) |

### Storm response

| 720p high water | 1080p high water |
|---|---|
| ![South Bank during storm on seed 1337](audit/714/1337-storm.jpg) | ![South Bank during storm on seed 42](audit/714/42-storm.jpg) |

### Multiplayer and gameplay

The speedboat check runs a driver and passenger in a populated room with an independent prediction map. It queues input and snapshots for three ticks each way and holds a batch of snapshots for up to 18 ticks. Across both seeds the boat crossed the 200 m open-ocean threshold. Each driver processed 178 snapshots with zero measured position corrections. Each passenger received 180 snapshots. This covers the simulation and packet handling under injected delay. It excludes WAN transport and separate physical devices.

The regression pass covered 27 distinct suites, including 1,276 predicted diving inputs, 18 marinas, 72 slip departures, river and bed geometry, hull draft, storm drainage, swimming, rod holders, the tagged bluefin reload and single payout, commercial fishing, inventory, persistence, vehicle prediction and rendering. TypeScript and the production build passed.

### Reproduce

Use Node 24 with dependencies installed. Run each timing command in its own process with the other workloads stopped. Repeat the two server commands for a second pass. The browser check needs Python Playwright and Chromium. Set `CHROME` to the executable path if necessary. It starts a temporary in-memory server, pins the replay conditions in a disposable source copy and loads the built client.

```sh
npm run typecheck
npm run build
node scripts/test-all.mjs street-grades district-relief shore-contours submerged marinas hull-draft diving swimming storm-surge tidal-coast fish-habitat shore-fishing rod-holders commercial-fishing boats boat-bridge-view camera-switch multiplayer-motion netcode persistence inventory render-streaming ctrl-crouch keyboard-capture controls-clash combat-parity terrain-prediction
python scripts/terrain-browser.py /tmp/bayhaven-714
node --expose-gc --import tsx scripts/terrain-audit.ts 1337
node --expose-gc --import tsx scripts/terrain-audit.ts 42
```
