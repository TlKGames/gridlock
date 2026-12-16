# Branch 16 · Street doors from both sides

December 15, 2026 · P11-02 · Bayhaven seed 1337 · Base `22ed207` (Update 652)

## Exchange Row

At Office Tower door 1626, both players received the open state while the
street wall still displayed a closed double door. The hinged panels moved
behind that wall. At entry the local cutaway hid the building, leaving
the sidewalk observer looking at a painted door.

The facade now opens between the actual hinges and below the lintel
for the duration of the leaf animation. A street observer sees the
room through that gap without activating the room or hiding its building.
The opening clears when the leaves settle, when the observer leaves the
40 m door range or when the camera switches overhead. Server permissions,
collision, sight tests and network messages are unchanged.

## Paired camera check

A temporary harness joined two players to one local Room and recorded
both door messages and entity snapshots. The entrant and an observer
10 m outside used separate snapshot stores. Chromium rendered both
camera positions from each sample in the same scene. The observer's
active room stayed at -1 throughout.

| Sample | Entrant | Observer |
| --- | --- | --- |
| Open from the sidewalk | Double doors swing inward | Lobby visible through the frame |
| Pause and attempt to close in the threshold | Stays open | Entrant visible in the opening |
| Retreat and close | Closed exterior | Closed exterior |
| Reopen and enter | Street visible from inside | Entrant visible inside |
| Close from inside | Glass leaves meet | Closed exterior obscures entrant |
| Reopen, exit and close | Back outside | Entrant visible on sidewalk |

Both streams agreed at all 176 snapshot pairs across 11 camera samples.
Separate renders checked closed and open states at doors 367, 16828 and
17932. The shell check matched 2,527 standard street entrances, including
63 spanning two sections of wall. The other 105 entrances use separate
models or generators (65 trailer homes, 38 generated buildings and two
barns). This change leaves those renderers alone.

## Regression checks

All eight suites, the standalone door checks and the build and audit checks passed.

- `node scripts/test-all.mjs --jobs 2 exterior-doorways interior-ceilings remote-player-visibility interiors plain-interiors camera-switch storeys-walk indoors`
- `node --import tsx scripts/doors.ts` for walking, sight, staff locks, use and automatic closure
- `npm run typecheck`, `npm run build`, `node --import tsx scripts/front-budget.ts` and `npm run test:audit`

The new regression covers both sides of the doorway, a blocked close,
the closing animation, range, camera switches, a hidden shell, the
courthouse seam and isolation of adjacent, locked, upper-floor and roof
doors. Browser captures used Medium with shadows off in SwiftShader.
Positions were scripted. Hardware frame times and a deployed multiplayer
session were outside this check.
