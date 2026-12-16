# Branch 25 · Bayhaven integrated audit

**Build** [Update 661](https://github.com/TlKGames/gridlock/commit/e81847a4fc796293c8a4870d80acc4cc0c35b1cf) · seed 1337 · December 15, 2026 · audit only

**Performance and stability remain open.** The combined build survived the isolated 45-minute run. A browser crashed during the first attempt with competing tests. Three sampled intervals after the initial capture crossed the five-second update threshold. Simulation tails also exceeded the 30 Hz budget. Neither the software-rendered results nor earlier hardware captures certify desktop performance on this revision.

**217 of 218 default checks passed**, plus all 20 supplementary checks. The only suite failure was the loaded tow return. Three reruns each on 633 and 661 passed. See the [check ledger](branch-25/checks.csv) for individual results and timings. The 52 plan entries below describe broader coverage.

## Findings to reproduce first

1. **Renderer crash under competing load.** The host page disappeared from the room by the 90-second checkpoint and Playwright reported a crash at 104 s. The observer advanced to the hospital upper floor. The initial run overlapped the automated suite, with calendar workers active around the failure. On retry the suite was paused and 1.4 GiB of unrelated temporary fixtures moved out of memory-backed storage. No second crash occurred in the long run. Those two changes confound attribution. No process kill reason was captured. Recheck concurrent browsers with per-process memory, exit reasons and GPU diagnostics. The failure is distinct from a heartbeat timeout.
2. **Delayed client callbacks.** After excluding each browser's first sample, which includes startup, A recorded gaps of 6,175 ms and 5,061 ms in upper-floor sample windows (loops 6 and 9). B recorded 5,369 ms in the first rural window. These are browser WebSocket message callback intervals, including scheduling and rendering. They show delivery delays within the test. No WAN latency was measured. Match server send, browser receipt and frame timing on the same clock before assigning the cause.
3. **Tick tails.** Of 80,100 measured calls to Room.tick, 1,379 (1.72%) exceeded 33.33 ms. The worst took 266.22 ms during the lobby segment in loop 14. The largest 30-second p95 was 30.43 ms and the largest 30-second p99 was 118.13 ms. These are window statistics. The upper-floor segments had 380 overruns in 13,491 ticks (2.82%). The location, guest schedule, client load and clock covary. Repeat each independently before changing simulation code.
4. **Missing hardware acceptance.** Run FirstDrive.cmd, Live.cmd and Stress.cmd from scripts/visual-replay on a full clone with 661 as the game revision. Match the original RTX 3080 and repeat on the minimum-spec laptop. Compare all 108 passes, 12,960 moving frames and 108 switches per build, first and repeat tails, launch and shader cost, memory and worst-frame footage. Capture the two live drives separately. The last saved RTX candidate was 9930b40c. Its zero first-drive stalls above 100 ms are historical evidence only.

## Mixed session

Two independent local Chromium instances used the production client with Medium, sun shadows, default population and the ordinary server worker. Each used a 640 × 360 viewport on SwiftShader to exercise resource lifetime. This is below the supported desktop floor. The separate desktop checks are identified below. No public rooms or player saves were used.

A probe in a disposable server copy staged the players at six locations per three-minute loop. Each 30-second segment began with a scripted move. The route covered (900,781), rural road (2530,90), hospital lobby, upper hospital floor, bridge (963,1240) and a return to (900,781). It requested clear, rain, fog, clear, rain and clear respectively. Four lightweight Room.join guests entered on the rural segment and one on the upper floor, leaving on the next transition. Only A and B used browsers and WebSockets. These scripted placements test streaming and recovery. They skip continuous travel, pathfinding and vehicle control.

- 15 loops, 75 successful guest joins and 75 departures. Both real clients reached the final browser sample at 2,703 s with advancing snapshots, visible pages, enabled sun shadows and zero observed context losses. All 15 map opens and closes matched the expected sampled state.
- All 90 paired route samples were captured. Five A samples (loops 6, 8, 9, 10 and 15) still reported lobby coordinates when the upper floor was expected. At the following boundary the server recorded A upstairs each time. Browser and server clocks began about ten seconds apart, so a sampled mismatch cannot be turned into an exact transition duration. The original B offset of +1.4 m placed it 0.2 m beyond the east wall before collision resolution. Exclude those views from evidence of a second occupant inside.
- The two pages shared only 307 one-second buckets with two or more observed renderer frame counter changes apiece, despite 2,228 buckets with multiple animation callbacks. The latter would overstate activity. Neither measure is a hardware replay with verified moving draws. The 900-second overlap gate remains open.
- [Endurance measurements](branch-25/endurance.csv) contain the 90 route checkpoints. Server timing columns refer to the preceding interval, with no timing at row one. The browser clock started first, so shutdown preceded the last server boundary. Only 89 complete server windows (2,670 s) are included. Timing excludes the probe's guest changes, position changes and logging. Heap and geometry samples cannot establish retained allocations or VRAM usage.

### Same street, first, middle and final returns

| Loop | A JS heap MiB | B JS heap MiB | A geometries | B geometries | A / B textures |
|---|---:|---:|---:|---:|---:|
| 1 | 463.7 | 515.8 | 1,201 | 1,184 | 141 / 140 |
| 8 | 474.9 | 497.8 | 1,519 | 1,464 | 144 / 147 |
| 15 | 476.3 | 523.5 | 1,544 | 1,449 | 142 / 142 |

Geometry counts grew mostly in the first half. JS heap fluctuated, with sampled peaks of 521.9 and 557.7 MiB. This does not establish a leak or rule out allocation pressure. The return views show snow giving way to bare pavement as the clock advances into evening. The views allow a scene recovery comparison under changing lighting.

## Hospital control at 1280 × 720

A separate two-client Medium run moved B west of the elevator instead of east. Both clients occupied the hospital lobby and fourth upper floor in two cycles, then returned outside. All four paired upper-floor coordinate samples agreed with the intended floor. A screenshot of B exceeded its 12-second deadline on the first ascent. The repeat captured both views. One early lobby sample still had B at spawn. The corrected test checks arrival and visibility with no guest injection. It does not rule out the mixed-run delays or exercise live walking through every door.

## Server controls

Ran `node --expose-gc --import tsx scripts/perf-tick.ts N 60 together 60` with 60 simulated seconds of warm-up, then 1,800 measured ticks per run. These were separate, browser-free tests. The script uses a strict 33 ms cutoff. It differs from the mixed run's 33.33 ms threshold and workload.

| Players | Mean | p95 | p99 | Worst | Over 33 ms |
|---|---:|---:|---:|---:|---:|
| 2 | 4.78 ms | 8.14 ms | 10.99 ms | 131.4 ms | 7 |
| 6 | 5.27 ms | 9.12 ms | 12.73 ms | 28.7 ms | 0 |

The short six-player sample does not establish a throughput gain or guarantee a sustained ceiling. Profile long runs with the same route and guest timing on separate client and server machines before attributing outliers.

## Additional integrated checks

- TypeScript, Vite production build, the core/socket/lobby audit and all 17 replay harness tests passed. The build used for the long run matched the clean rebuild byte for byte.
- Three fresh 1280 × 720 Low clients each reached movement, then saw advancing server timestamps in three consecutive five-second windows. Movement occurred after 40.28, 38.39 and 38.99 seconds on the software renderer. The short check does not enforce continuous delivery within each window.
- Eight first-radar checks passed across 720p Low and 1080p Medium, cold and returning profiles, with and without recording. All showed an opaque center and 5,076–5,310 unique colors. These checks start through the play URL, so the title menu is outside their scope.
- All 17 shipped GLB headers and JSON chunks were readable. All 57 indirect keys resolved in the browser. The same 37 active camera anchors produced 148 views at noon and 10 PM in July and January, at Medium with shadows off. Peak calls stayed at 574. Each image had nonzero visual range. Against the approved Branch 24 preview the mean absolute channel difference at 48 × 27 was 0.62 on a 0–255 scale, with a worst image mean of 1.78. This screens for large scene changes and does not certify recognition at speed.
- The rider browser probe initially attempted an absolute import from a different Vite root after the district check. Rerunning against the actual checkout passed 10,800 pose checks. The maximum absolute error was below 0.000001 m.
- All 20 supplementary checks passed. These included actor transforms, doors, Sellow photo selection and transactions, both airport suites, Tag, minimap direction, boats, bridge rails, rejoining, passenger smoothing, trains, riders, tack, NPC transit, morning feeder demand, bar games and story 1.6. Bar games finished in 65 seconds with concurrent work, beyond the old 50-second cutoff.

### Intermittent tow return

During the parallel suite, npc-tow failed at scripts/npc-tow.ts:452 on the first clear crosswalk run. The truck did not register a loaded return through the driveway within the test window. A prior sequence of two tows passed. The first scenario uses the real clock before the test switches to controlled planning times. The assertion alone does not establish a pathfinding cause.

I alternated three single-suite invocations each on the 633 and 661 source trees. All six passed. Other jobs were running on the same machine. The tow test, server AI folder and towing system are unchanged across these revisions. The world and scenery code differ. Keep this as an intermittent failure with no established introducing commit. Capture the route state, planning slices, blocked turn and last position at timeout on the next reproduction.

## Coverage of the 52 original checks

The 633 column records the original verdict. A row can include several distinct issues. Branch numbers point to the accepted heads below.

A **Test** row has automated or rendered evidence for the specific behavior listed. **Partial** means some of the original scope was sampled. **Open** means the requested observation is missing. **Issue** flags evidence requiring investigation. Counts describe coverage, not a count of defects.

Test 22 | Partial 23 | Issue 3 | Open 4

| Check | 633 | Branch | 661 | Evidence and limits |
|---|---|---|---|---|
| 01.1 Build and inventory | Passed | 00 | Test | Production build, front-budget, 17 GLB headers and JSON chunks (1,214 nodes) and 57 indirect model keys. |
| 01.2 First session | Failed | 01 · 03 | Partial | Cold client and first-radar checks. Normal title fade, sign-in, invite and Continue need human timing. |
| 01.3 Capture reliability | Failed | 00 · 01 | Issue | One browser crashed under parallel load. The isolated repeat is recorded separately. |
| 01.4 Controls | Passed | 03 | Partial | Controls, keyboard capture and camera checks cover bindings. Physical input handoff remains open. |
| 02.1 City identity | Partial | 24 | Partial | 37 cameras on seed 1337, both seasons and hours. Cobalt Bay stays unassigned by design. |
| 02.2 Scale and composition | Passed | 24 | Partial | Crown Center street and district samples. No repeated human scale judgment. |
| 02.3 Visual hierarchy | Failed | 09 | Partial | HUD layout and live objective samples. Repeat a full northbound drive with the wanted display. |
| 02.4 Materials and finish | Passed | 24 | Partial | Street, tower and animal samples. Continuous material shimmer needs a hardware review. |
| 03.1 Camera sweeps | Failed | 04 · 05 | Test | Zero full losses in 72 switches. Chase checked across 88 definitions, five zooms and three rates. |
| 03.2 Occlusion | Failed | 06 · 07 | Test | train-chase and boat-bridge-view cover clearance, occlusion and restoration. Wakes and visual fades need motion review. |
| 03.3 Change of control | Failed | 04 · 05 · 06 · 16 | Partial | Camera and doorway control tests. No full rendered boarding, reversal and exit ride in every mode. |
| 03.4 Display changes | Partial | 00 | Open | Physical controller, Windows focus, pointer lock, resizing and fullscreen changes need a desktop session. |
| 04.1 Street surfaces | Failed | 19 | Test | Snow, render-streaming and bridge approach checks. Compare a cold arrival visually on hardware. |
| 04.2 Street furniture | Failed | 21 | Test | driveway-fixtures checks the signal and hydrant cases on 42, 99 and 1337. |
| 04.3 Lots and land | Partial | 21 | Partial | Garage and driveway controls. A wide-vehicle sweep through every lot was not repeated. |
| 04.4 River and harbor | Failed | 07 · 19 | Test | Boat bridge views, boats and bridge rails. First-person spray and reflections remain visual checks. |
| 04.5 Elevated railway | Partial | 06 | Partial | Trains, npc-rail and chase coverage. Platform lighting and a full passenger loop still need observation. |
| 05.1 Exterior kits | Partial | 16 · 17 · 24 | Partial | Exterior doorway, listing and model checks. No complete street kit art review. |
| 05.2 Interior plans | Failed | 15 | Test | 40 layouts, 25 repaired rooms, 19 stair openings and 2,530 plain interiors sampled. |
| 05.3 Floors and cutaways | Failed | 15 · 16 | Test | storeys-walk, interior-ceilings, exterior-doorways and hospital floor samples. Staged jumps exclude the travel between floors. |
| 05.4 Landmark tour | Partial | 24 | Partial | District sweep and airport checks. The original 18 paired landmarks need recognition testing. |
| 05.5 Changing spaces | Failed | 17 | Test | 280 listing sightlines, lot selection, transaction and occupancy checks. No full rendered purchase tour. |
| 06.1 Creator parity | Passed | 22 | Partial | Wardrobe fit, cabin and pose samples. Creator appearance across all seven views remains open. |
| 06.2 Body motion | Failed | 22 | Test | 60 outfits and 110,220 floor poses plus crouch and rink controls. A foot spanning two stairs can still cross a riser. |
| 06.3 Crowds and NPCs | Failed | 23 | Test | Bus boarding, ordinary rush, NPC transport and handoff counts. No pathfinding around street furniture during the short approach. |
| 06.4 Animals | Failed | 22 · 24 | Test | Mounted boot probes, rider checks, tack and the procedural dog. Contact with all clothing edges is not guaranteed. |
| 07.1 Fleet inventory | Failed | 18 | Test | Vehicle presentation and cabin suites include the Earthshaker tire reference plane. |
| 07.2 Cabin fit | Partial | 05 · 18 | Partial | Cabin and chase tests. Hands, mirrors and hats in long moving vehicles remain a visual check. |
| 07.3 Motion and lighting | Failed | 08 | Test | 88 definitions, seven states, six times and 59 responsive models. Rain glare and observer recognition remain subjective. |
| 07.4 State changes | Failed | 18 | Test | Dealer rigs, trailers, recovery and towing. No continuous live purchase-to-hitch drive. |
| 07.5 Transit operations | Failed | 05 · 06 · 23 | Partial | Bus and rail simulations plus camera checks. Verify a full rendered feeder and passenger loop. |
| 08.1 Day cycle | Passed | 08 | Partial | Clock, seasonal scenery and lighting thresholds. No complete visual day and night cycle. |
| 08.2 Shadows and reflections | Partial | 02 | Partial | Medium shadows enabled in the mixed session. Reflections and high-quality recovery need physical graphics hardware. |
| 08.3 Light range | Partial | 08 | Open | No new two-way distance measurements of individual lamps and signal halos. |
| 08.4 Weather transitions | Failed | 20 | Test | Softened lightning, weather-months and rain/fog transitions. No fresh human flicker threshold evaluation. |
| 08.5 Snow lifecycle | Failed | 19 | Test | Snow state, driving, snowplows, road use and seasonal views. Live multiplayer thaw remains open. |
| 08.6 Effects and feedback | Failed | 20 | Partial | Lightning and presentation regressions. Exhaust, dust and damage cues need normal-speed review. |
| 09.1 Front end | Passed | 03 | Partial | Render-streaming and first frame. The full title, character and invite menu matrix was not repeated. |
| 09.2 HUD combinations | Failed | 09 · 11 | Test | HUD layout, inventory, round results and live samples. Narrow diagnostic captures do not establish supported display layout. |
| 09.3 Map and navigation | Failed | 12 | Test | Map navigation, route retention, minimap facing and live map toggles. Physical controller still open. |
| 09.4 In-game interfaces | Failed | 17 | Partial | Sellow price and frontage regressions. No exhaustive tour of phone and pause screens. |
| 09.5 Accessibility | Partial | 09 · 20 | Open | Physical pad, Windows 125% and 150%, color-only cues and moving contrast require a human pass. |
| 09.6 Update 633 regression | Failed | 09 · 11 · 12 · 19 | Test | HUD, map, inventory and road snow controls address the update 633 cases. |
| 10.1 Jobs and story | Failed | 11 | Partial | Story checkpoints, inventory and service schedules. Replay the complete Four Minutes retry flow visually. |
| 10.2 Side activities | Partial | 11 | Partial | Bar games (65 s), tables (55.8 s) and rink checks. Interactive completion of every activity remains open. |
| 10.3 Player feedback | Failed | 11 | Partial | Revive, jail and results logic. Simultaneous human revive and targeting transitions remain open. |
| 10.4 Modes and end states | Failed | 09 · 10 · 11 | Test | Round results, Tag, time ties and standings tests. Spectator transitions on an external server remain open. |
| 11.1 Observer comparison | Failed | 12 · 13 · 14 · 16 | Partial | Two live local views, staged room transitions and door ownership checks. The position offset limited the original interior comparison. |
| 11.2 Network and crowds | Failed | 01 · 13 · 14 | Issue | Live snapshot gaps crossed five seconds on software rendering. Local reconnect and six-seat tests do not cover internet latency. |
| 11.3 Streaming and detail | Failed | 02 · 14 | Test | Remote player visibility, actor transforms, nearby playback and vehicle streaming. No new hardware crossover timing. |
| 11.4 Frame pacing | Partial | 00 · 02 | Open | No physical GPU. Earlier candidate recordings do not measure 661. |
| 11.5 Endurance | Partial | 00 | Issue | Full mixed-session evidence below. The first concurrent run lost a page. Hardware overlap remains unverified. |

## Accepted changes in main

First-parent integration commits from the original [f927592a](https://github.com/TlKGames/gridlock/commit/f927592ae5ee9cbbdc2aae797d17e0a16383252c) baseline. The menu and loading reconciliation in [4a026b17](https://github.com/TlKGames/gridlock/commit/4a026b175c2a47676a05fc0bc3c1b3910ac178eb) and the subsequent documentation update are included.

| Branch | Change | Accepted revision |
|---|---|---|
| 00 | Comparison tooling | [5ca8a396](https://github.com/TlKGames/gridlock/commit/5ca8a396a1509c2ab4cdbb7184b857082eb53b1d) |
| 01 | Startup and heartbeat | [128408d1](https://github.com/TlKGames/gridlock/commit/128408d1b564d194a42a1080dc35226d74272ec7) |
| 02 | First drive and shader preparation | [df29e37d](https://github.com/TlKGames/gridlock/commit/df29e37d9a73340853562bfe36eac021e8f74ac0) |
| 03 | First exposed frame and title | [1f3016ba](https://github.com/TlKGames/gridlock/commit/1f3016ba2ceb208ce45acacbcb1b3c48b38a828b) |
| 04 | Camera switching | [a9bd7cbf](https://github.com/TlKGames/gridlock/commit/a9bd7cbf133d4b83460d7e753ebcb9f7352f76d0) |
| 05 | Vehicle chase clearance | [b81a4091](https://github.com/TlKGames/gridlock/commit/b81a4091779e36f5bd04d10ebf60800f0703b276) |
| 06 | Rail camera | [290d815a](https://github.com/TlKGames/gridlock/commit/290d815a5856e5577f0b2328b11be4443f119b42) plus [6eaa995e](https://github.com/TlKGames/gridlock/commit/6eaa995e6a04d8f12117e84ff3b1319db64b73dc) for the interior |
| 07 | Boat underpasses | [b69287fe](https://github.com/TlKGames/gridlock/commit/b69287feedc92ba60e8562b3debe95bdd485aa23) |
| 08 | Brake and reverse lights | [899e2c80](https://github.com/TlKGames/gridlock/commit/899e2c80843284822a090c7336a832ee485da277) |
| 09 | HUD layout | [a665dea2](https://github.com/TlKGames/gridlock/commit/a665dea2263ea489a3dfe1fb7457cdd2c4e5f6e6) |
| 10 | Round standings | [84785f39](https://github.com/TlKGames/gridlock/commit/84785f3906591415a9341fc0f3dd32c8a0ee4a8f) |
| 11 | Overlay transitions | [203a4cad](https://github.com/TlKGames/gridlock/commit/203a4cad91f168e9a48b761f6c714d670f2520c5) |
| 12 | Map navigation | [5549339c](https://github.com/TlKGames/gridlock/commit/5549339c8db16a653d1a47d3823bc3ff433f596a) |
| 13 | Nearby vehicle playback | [8565578f](https://github.com/TlKGames/gridlock/commit/8565578f15cc818125ba4f3b8a7a75b10595323e) |
| 14 | Remote visibility | [b2dc480f](https://github.com/TlKGames/gridlock/commit/b2dc480f1b6595d36d95a4b357b4db1f2aa0c987) |
| 15 | Ceilings and roofs | [22ed2075](https://github.com/TlKGames/gridlock/commit/22ed2075687db097c5efcc8c7d40105e41e974cf) |
| 16 | Exterior doors | [3ebb2e60](https://github.com/TlKGames/gridlock/commit/3ebb2e607302a997f69633302d852cfa7fde4848) |
| 17 | Listings and prices | [7123557c](https://github.com/TlKGames/gridlock/commit/7123557ce4887e58e0cb2acf738ff82014840200) |
| 18 | Vehicle presentation | [bd471cdd](https://github.com/TlKGames/gridlock/commit/bd471cddaec2d3598d53ee0a52fcf8b7372e00ce) |
| 19 | Snow and bridge approaches | [f96028f7](https://github.com/TlKGames/gridlock/commit/f96028f7356001516f7f8760c4e0db077d205392) |
| 20 | Softened lightning | [a5e898d8](https://github.com/TlKGames/gridlock/commit/a5e898d891e1b647b0ddff2b4160985ff52e44ee) |
| 21 | Driveway fixtures | [074040c6](https://github.com/TlKGames/gridlock/commit/074040c604a03133c0d688ac15ca196eb9ce09a4) |
| 22 | Shoes and riding positions | [539ff077](https://github.com/TlKGames/gridlock/commit/539ff077ae9b777bd98948c306a018f93a343360) |
| 23 | Bus boarding | [5f898f16](https://github.com/TlKGames/gridlock/commit/5f898f16b6bd221216d6f6f55246994a703001c5) |
| 24 | Entrances and landmarks | [e81847a4](https://github.com/TlKGames/gridlock/commit/e81847a4fc796293c8a4870d80acc4cc0c35b1cf) |
