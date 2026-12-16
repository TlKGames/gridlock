# Branch 25 · Winter shelters under the L

Bayhaven · December 16, 2026 · Update #687 · Based on TlKGames/gridlock main at `cdc1c76`

## Player experience

Dome and ridge tents become matching igloos when ground snow reaches 12 inches. They turn back into tents at 6 inches or less. Between those depths, the previous shelter type persists across saves and joins. These are tunable [Bayhaven defaults](../src/universes/bayhaven/rules.ts). Snow on plowed streets and the calendar have no effect on the decision.

Both igloos already ship in the park model set. Each replaces a tent with the same size and entrance orientation. Residents keep their existing sleeping spots beside the entrance and their normal hours. Mattresses, other shelter types and loose gear stay as they were. Inspecting a resident at a winter shelter shows the change in their activity.

The server evaluates continuous snow depth when camp life updates. One message carries both winter status and police recovery, including on join. A cleared spot stays unavailable and invisible until its rebuilding stage. When it reopens, the current snow state determines which model appears. No households, beds or new collision shapes are created.

## Re-audit

Run the [winter regression](../scripts/winter-camps.ts) and related checks from the repository root.

```sh
node scripts/test-all.mjs winter-camps camps camp-recovery snow-state weather-months bums persistence
node scripts/test-all.mjs snow-driving snow-plows npc-life save-off-tick
npm run typecheck
npm run test:audit
npm run build
```

- The server test crossed both thresholds and varied the depth 120 times in winter without repeat shelter messages. It checked a live sleeper, bed positions, vacancies, collision and the walking leg from each igloo to its alley.
- A new player joined restored rooms at 9 inches with each possible prior state. A third reload covered partial rebuilding. A simultaneous snowfall and sweep produced one consistent update. Repeated thaws and freezes preserved every unavailable spot through all three mornings.
- A separate run of the camp movement simulation with deep snow kept igloos active throughout. All eight departing residents left their spots. A returning resident walked 38 meters home without turning back.
- Type checking, the production build and the core, socket and lobby audits passed. Front-end text fit on 72 screens at each of nine viewport sizes.
- In Chromium, the first camp's five tents used 15 model parts. The five igloos used 25. Clearing left zero visible tent or igloo parts. Partial recovery and thaw restored the expected models. The fallback boxes passed the same sequence.

## Stable rendering comparison

Headless Chromium with SwiftShader, seed 1337, 480 × 270, fixed camera above the first camp, camp meshes only. Four batches per state in alternating order, eight warm-up frames before each batch, 30 timed frames per batch. Each sample included a one-pixel readback to wait for WebGL. No shelter change occurred inside a timed batch.

| State | Frames | Median | 95th percentile | Draw calls | Triangles |
|---|---:|---:|---:|---:|---:|
| Tents | 120 | 4.4 ms | 6.4 ms | 44 | 26,488 |
| Igloos | 120 | 4.3 ms | 7.4 ms | 52 | 28,512 |

Median times were close. The winter scene used eight extra draw calls and its 95th percentile was 1.0 ms higher in this run. The renderer skips fully hidden batches and updates instance transforms only at changes. This isolated comparison cannot predict whole-game FPS or performance on a player's GPU. A live two-player visual playtest remains unverified.
