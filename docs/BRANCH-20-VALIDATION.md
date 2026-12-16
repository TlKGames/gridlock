# Branch 20 · Softened lightning

15 December 2026 · Bayhaven · P8-03 · based on main f96028f (update 656)

Softened previously scaled the two Full pulses to one quarter of their intensity. It now rises smoothly from zero to 0.25 at 160 ms, then fades smoothly to zero at 600 ms. The two curves meet with zero slope. The city, bolt, rain and snow use the same value. The saved option, strike count and thunder timing inputs are unchanged.

## Matched strike

The Full trace matched the original at all 620 one-millisecond samples. The last column measures the mean of the 8-bit RGB channels in the rendered Softened frames. The other columns are renderer inputs.

| Time | Full | Previous Softened | New Softened | Frame mean |
| --- | ---: | ---: | ---: | ---: |
| 0 ms | 1.00 | 0.25 | 0 | 45.52 |
| 40 ms | 1.00 | 0.25 | 0.0391 | 51.37 |
| 80 ms | 0.15 | 0.0375 | 0.125 | 62.79 |
| 160 ms | 0.75 | 0.1875 | 0.25 | 77.76 |
| 300 ms | 0.5921 | 0.1480 | 0.1902 | 70.94 |
| 600 ms | 0 | 0 | 0 | 45.66 |

Reviewed 12 stills in Chromium with SwiftShader on seed 1337 at 10 PM. Both modes used the same storm, view from (900, 781), precipitation seeds and bolt at (866, 783). The test used a local renderer without a radio server. Physical GPU timing and live multiplayer were not tested.

## Re-audit

- At 15, 30, 60, 120, 144 and 1,000 updates per second, Softened had one peak in both rain and snow. Repeated snapshots of one strike did not restart it.
- The bolt hid indoors and the rain and snow shaders received the room bounds. The light kept fading across the threshold.
- After a browser reload the settings still read Softened, reduced camera shake (0.4) and damage flashes off (0). Resetting lightning alone restored Full. With damage flashes off, the incoming direction arc stayed visible and rotated by −90° when the camera turned 90°.
- All five targeted suites, type checking, production build, front-end budget and core audit passed.

```sh
node scripts/test-all.mjs --jobs 2 softened-lightning weather-months combat-presentation keyboard-capture render-streaming
npm run typecheck
npm run build
node --import tsx scripts/front-budget.ts
npm run test:audit
```
