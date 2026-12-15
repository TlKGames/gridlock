# Branch 11 · Bayhaven HUD transitions

December 15, 2026 · P9-05 / P10-04 / P10-05 · Base `84785f3` (Update 647)

## Reproduction and changes

- Opening inventory left the station line visible beneath the dimmer. The
  inventory now hides the entire radio display through CSS. Playback and
  the current title stay with the existing player.
- Four Minutes sent a failure, a guide to Swiftbox, an active mission with
  an empty objective, then the next Eastfield delivery. The old failure
  stayed visible through all four messages. The HUD now cancels its timer
  on the matching active mission. Requesting Retry or receiving a guide
  does not count as a restart. The mission packet identifies the run by
  title and giver, so the HUD compares those fields, including the story
  contact. No wire format changed.
- The standalone death notice and the results card both used the center
  of the screen. While standings are up, local status and any brief banner
  now fit above them. Respawn, revive and release remove the local notice
  without resetting the eight-second results timer.

## Re-audit

Chromium replayed captured Bayhaven packets and controlled HUD states.

- At 1280 × 720, two inventory open/close cycles hid and restored Snotify
  and Iron Comet. Playback time advanced through both cycles without a
  pause using a short WAV excerpt of the repository track.
- The immediate Four Minutes replay cleared the failure on the active
  packet. Delaying beyond three seconds left no stale failure. A guide
  without a restart kept the notice until timeout. A success followed by
  a guide retained its message. The server checkpoint test also exercised
  invalid requests, resuming after the first delivery and one payout.
- At 640 × 480, 800 × 600, 1280 × 720 and 1920 × 1080, six Frag race
  scores and the next-round footer remained readable with death, down
  and arrest notices. Quick recovery restored the centered table. Chat
  retained focus, draft and selection. The results expired normally.
  Server tests covered One Life memorials, revival, jail and release.
- Checked six arcade leaderboard columns and 30 rows, Brickyard entry,
  pool and darts turn clocks, blackjack actions, the jukebox catalog,
  both skate hut seasons and exits. These were sampled screens alongside
  automated gameplay checks. No live multiplayer or touchscreen playtest
  was performed.

## Automated checks

All nine targeted suites passed with
`node scripts/test-all.mjs --jobs 2 round-results hud-layout inventory story-checkpoints revive hardcore jail-restart rinks snotify-shuffle`.
The round results test now checks failed restarts, guides and subsequent
success notices. Separate arcade attendant, bar games, darts modes, pool
rules, tables and jukebox checks passed. Type checking, production build,
front-end budget and `npm run test:audit` passed.
