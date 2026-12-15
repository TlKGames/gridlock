# Branch 12 · Bayhaven map navigation

December 15, 2026 · P9-01 / P9-02 · Base `203a4ca` (Update 648)

## Reproduction and results

At 1280 × 720 and 0.9 px/m, three 786 px drags from a center of
(900, 781) put the original map at x = −1720. A click near the center
created a 13-vertex route to x = −1677.22. Eight left commands from
(200, 150) followed by confirm created a 21-vertex route to x = −1044.44.

Both paths now stop at x = 0. The same mouse click lands on valid water
at x = 42.78. Separate clicks 6 and 180 px past the boundary left the
existing target and route intact, including within the waypoint's usual
clear radius. Explicit clears still work. The map center can reach every
edge, so blank space beyond the coastline remains visible.

The server previously cleared a rider's route on an out-of-range pair and
coerced strings or nulls inside pairs to numbers. The room now accepts a
finite in-bounds number pair or an explicit null. Other packets leave the
last waypoint in the player list unchanged.

## Re-audit

- Chromium with Bayhaven seed 1337, 1280 × 720 at 1× and 2× pixel density.
  At each density, mouse drags and controller commands reached all four
  edges and four corners. Confirm, rejected clicks, anchored zoom, center
  zoom and reopen passed. A touch drag and rejected tap passed as well.
- Inspected the rendered map with three players spaced 2 m by 1.2 m at
  2.5 px/m, one down and one followed. All names separated and the
  upper-right name moved inward. Checked the follow ring, down cross,
  job and custom routes, bus, train and both yard pins. Picking a moving
  player updated the route and produced a follow update after one second.
- The new map-navigation test covers controller corners, water, rejected
  targets, shared waypoint packets through Room.onMessage and playerList,
  independent job routes, and 36 player layouts. Equal-distance picks
  prefer downed players, then followed players, then the lower player ID.
- TypeScript, production build, front-end budget, core, socket and lobby
  audits passed. All eight targeted checks passed.

```sh
npm run typecheck
npm run test:audit
npm run build && node --import tsx scripts/front-budget.ts
node scripts/test-all.mjs --jobs 2 map-navigation coop hud-layout train-chase npc-bus heavy-tow npc-tow tow-yards
```

Controller commands and touch events were simulated. The browser used a
local map fixture, and the server ran separately in process. No physical
controller or deployed multiplayer session was tested. When all nearby
rows are occupied, lower-priority names can be omitted while their dots
and hover pins remain.
