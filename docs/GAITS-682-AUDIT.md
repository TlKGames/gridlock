# Walk styles · Branch 20 · #682

December 16, 2026 · TlKGames/gridlock · Parent `7d408e8c`

## Playtest

Create a character or select **Edit character → Walk style**. Use the arrows on **Style** or click a name. Switch **Preview** between Walk and Sprint. Drag the figure or use Q and E to inspect a side or rear view. Go back and save. Reopen the character, then walk and sprint beside a friend.

The [style list](../src/shared/packs/gaits.ts) contains Casual, Brisk, Relaxed, Swagger, Slow roll, Strut, Waddle, Bounce and Limp. Each has separate walking and sprinting parameters. The preview pace is temporary. The character keeps a stable style key, with Casual as the fallback for missing or invalid keys.

## Implementation

The [creator](../src/client/front/builder/builder.ts) and [world renderer](../src/client/render/worldView.ts) share the [same animation](../src/client/render/gaitPose.ts). The existing player roster carries the style in the saved appearance. Each client advances the animation using local or interpolated speed. Exact step phase can differ across clients. Movement, collision, camera tracking and authoritative speed remain independent of style. Special actions such as crouching, skating and parkour use their existing poses.

## Re-audit

- On seed 1337, two simulated players took identical inputs in adjacent lanes. Each of nine styles matched the default over 15 server ticks at both paces. They covered 3.25 m walking and 4.7125 m sprinting. Using open parallel lanes kept scenery near spawn from affecting the comparison.
- All nine keys survived server validation, a serialized character database row, and delivery to the second player's connection with hat, glasses, chain and watch choices intact. Malformed keys and legacy saves fell back to Casual.
- The floor check measured 175,020 poses, including 64,800 gait samples across 60 body, height and shoe combinations. It measured transformed geometry independently of floor correction. The wardrobe suite checked 1,080 outfits and attachments.
- Chromium cycled the nine choices at both paces and created a character with Limp. The menu check visited 78 screens at each of nine viewport sizes. A side-on sprint initially overlapped the choices. After widening the preview framing, a separate 1280 × 800 check showed Casual, Slow roll and Limp from different angles without overlap or browser exceptions.
- Ten selected suites, TypeScript, the repository audits and the production build passed. The peer check used simulated connections. A live two-computer multiplayer session remains untested.

## Repeat

```sh
node scripts/test-all.mjs gaits foot-contact character-import multiplayer-motion accounts combat-pose melee-pose wardrobe-fit parkour character-alias --jobs 3
npm run typecheck
npm run test:audit
npm run build
```

With a local server and Chromium available, run the menu test against the server's URL.

```sh
node --import tsx scripts/front-labels.ts 'http://127.0.0.1:5228/?mute'
```
