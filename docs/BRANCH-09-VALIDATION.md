# Branch 09 · Bayhaven HUD layout

December 15, 2026 · V2-01 / P9-03 / P10-01 · Base `899e2c8` (Update 645)

## Reproduction

At 1280 × 720 the original race panel started at y = 170. In a Tag
fixture the role and clock occupied y = 176–198. A northeast objective
placed its distance label over the top of the wanted stars. With six
connections the performance report extended to y = 379 and pushed the
compass down to y = 383–436.

## Changes

The race card now follows the status stack as the role wraps. Short
windows show fewer whole standings rows to keep the lap, position, times
and vehicle readout visible. The scoreboard scrolls in the space between
the columns. Chat and inspection share the height above the radar.

The objective reserves room for the pin, arrow and measured distance,
including floor text. When blocked it first moves inward along its
bearing. If a panel blocks that path, the pin can shift sideways while
the arrow still points toward the destination. If the whole screen is
occupied, the marker waits for space. Panel measurements use resize
notifications instead of reading all the DOM rectangles every frame.

With **Settings → HUD → Performance monitor** enabled, the live readout
shows FPS, ping, mean server tick time and browser heap. Open
**Pause → Performance details** for frame history, rendering, server
and player data. The compass keeps its text height as the strip narrows.

## Re-audit

- Chromium loaded Bayhaven and the game HUD modules on a fixture page.
  A top-down ChaseCamera moved north from (900, 796) to (900, 766)
  toward the latitude of the Swiftbox depot at (1496.52, 541.23) on
  seed 1337. At zero and four stars, 361 samples per pass across 12
  viewports yielded 8,664 placements with no panel collisions or
  arrow errors above 0.01 radians.
- A separate sweep used 72 bearings at each size, an upstairs label,
  Saltmarsh Oval with ten entrants, the Tag role and clock, six
  diagnostic records, compass, chat input, inspection and quick slots.
  Grid and racing each ran with the six-player scoreboard open and closed.
  All 3,456 placements kept the marker visible. No measured label or
  panel overlaps remained. The scoreboard itself is a deliberate overlay.
- At 640 × 480 the full diagnostics page included the sixth player,
  scrolled vertically without horizontal overflow and returned to the
  pause menu with Backspace.
- Desktop sizes in CSS pixels were 640 × 480, 720 × 480, 760 × 520,
  800 × 600, 900 × 600, 960 × 540, 1024 × 768, 1100 × 620, 1280 × 720,
  1366 × 768, 1440 × 900 and 1920 × 1080.

The fixture uses controlled game states and sampled camera positions.
It does not measure a live six-client session, touch layouts or hardware
frame rates. For a playtest, watch the Tag line during a countdown, then
open the scoreboard while following a northeast objective.

## Automated checks

All eight targeted suites passed. Re-run with
`node scripts/test-all.mjs --jobs 2 hud-layout display-units keyboard-capture render-streaming races race-field race-traffic driving-visuals`.
The HUD test checks every degree with three label widths and both
scoreboard states. Type checking, production build, front-end budget and
`npm run test:audit` also passed.
