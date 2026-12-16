# Branch 19 · Snow on roads and bridge approaches

15 December 2026 · Bayhaven · P8-01, P8-02 and S4-02 · based on main bd471cd (update 655)

## Cleared roads

Using the production ground, marking and snow materials on seed 1337, face west from (900, 781) in March. Set all 1,082 street segments to zero and leave half an inch off-road. Compare the 620 × 215 crop at (155, 400) in a 1280 × 720 frame. The test used fixed daylight in a focused scene, so its baseline differs from the original full-city audit.

| Comparison | Pixels more than 25 mean RGB levels brighter than the bare control |
| --- | ---: |
| Update 655, cleared streets | 21,667 |
| After gating fresh and packed snow, before correcting paint | 4,143 |
| Final, cleared streets | 0 |
| Final, zero depth with the packed flag still set | 0 |
| Final, cleared again with tire tracks still in the buffer | 0 |

The final cleared crop matched the bare control exactly. Noise previously supplied its own depth. The remaining difference came from road paint below sidewalk height passing a drift test even at zero depth. Loose snow, packed snow and banked snow now each require positive depth at the point they affect. Curb berms still use their own depth.

The bare, half-inch loose, half-inch packed and six-inch road controls matched their pre-change crops. A compact laid 148 tire strokes in deep snow. In the same crop, tracks darkened 8,513 pixels by over 25 levels. A packed half-inch plow cut remained distinct from the adjacent six-inch lane.

## Last half inch

The client remembers the depth supplied by the last full or incremental snapshot, including zero. Until a snapshot arrives it can still use local weather. The street mask stays active during the thaw even if the physics field has become dry and inactive.

From half an inch in March, wetness 0 and 1 produced the same cover at all 3,600 updates at 60 Hz, reaching zero by 10 seconds and staying there at 60 seconds. Fresh clients given a zero snapshot started clear even during snowfall. No changes to snow simulation, network format or tire grip.

## Cold bridge and railway

At (962.52, 1239.95) the stripe appeared with the snow uniform already at full cover. Hiding 223 marking meshes left the band. Hiding the bridge assembly removed it. The flat overview at −0.13 m exposed the end of the deck at +0.10 m until the detailed ramp rose. The first two draws showed the defect. The exact settling frame depended on tile timing.

The overview now draws the existing ramp profile from roadZ, split at tile boundaries. The atlas drops each piece when local detail takes over and restores it on eviction. Tiles containing approaches take their final height immediately while the paint still blends. Crosswalks, detailed road geometry, bridge geometry and collision are unchanged.

- In a fixed approach view, the first-draw band sample (x 280–1049, y 580–624) went from 25,469 pixels below 100 mean RGB to zero. The settled sample was zero in both builds.
- Reviewed six cold compact chase draws and 18 warm positions from y 1225 through 1246.25 in both snow and summer. The dark band stayed absent and the summer crosswalk remained visible.
- Checked 10 snowy views each way and dry controls at the L seam near (638.86, 784.23). No persistent break or extra crosswalk appeared.
- Across seeds 1337, 42 and 99, checked 324 ramp positions before local detail, after replacement and after eviction. Restored heights were within 0.1 mm of the road profile.

## Repeatable checks

All eight targeted suites and the separate bridge rail check passed, including ten simulated hours each of blizzard and steady snow plus six hours of clearing. Type checking, production build, front-end budget and core audit passed.

```sh
node scripts/test-all.mjs --jobs 2 snow-state render-streaming snow-driving snow-plows snowmobile road-use starting-month boat-bridge-view
node --import tsx scripts/bridge-rails.ts
npm run typecheck
npm run build
node --import tsx scripts/front-budget.ts
npm run test:audit
```

The pixel measurements and driving views came from a separate Chromium and SwiftShader fixture using the game renderer. The automated snow-state suite covers snapshot handling, material inputs and ramp replacement. Physical GPU timing and live multiplayer driving remain unverified.
