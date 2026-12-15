# Front end: title, menus, characters, games, multiplayer

The design of everything before you're in the city. It is built (see "Build order" below): the city
alive behind the menus, one clean menu column, a character screen and builder, and multiplayer you
can find games in. The code is in `src/client/front/`. This page is the design the screens follow,
so read it before changing them. (It was written when the front end was a single centered web card
with a universe picker; that card is gone.) Games you host can be deleted from the Games screen
since #474.

## Principles

- **The city is the backdrop.** Every front-end screen sits over the real Bayhaven, rendered live
  by the game's own renderer: a slow attract-mode camera drifting down streets and over rooftops,
  in seasonal weather and late-afternoon light, under a dark gradient on the left. The camera
  uses the graphics preset’s normal resolution and detailed street surfaces. On startup the city
  and menu warm up behind a waterfront illustration for the current season, then fade into view together.
  A new game previews its chosen starting month. On joining or reopening, the room supplies its calendar
  day and month length so the loading screen shows its season until the first playable frame.
- **One menu column, left.** Industry-standard vertical list, big condensed type, the focused row
  marked by a bar and brightness. Sub-screens slide in from the left, like the in-game Esc pane,
  and list in smaller type. Nothing is cut short: a long label wraps onto a second line
  (`scripts/front-labels.ts` checks every screen at desktop, laptop and phone sizes). Nothing
  centered, no dimmed modal boxes; confirmations happen in place (delete is a hold).
- **The character beside every menu.** The one you play as stands beside the menus
  (front/portrait.ts): on the title screen from mid-stomach up with their name as a credit, on the
  other screens head to toe between the column and the panel (in Characters, whoever has focus).
  The builder shows its own. On a phone there's no figure: the character rides in a small card.
- **Every input.** Mouse, keyboard and pad (DualShock) all drive every screen: arrows / D-pad to
  move, Enter / ✕ to choose, Esc / ○ to go back. Every screen past the first ends with a
  **‹ Back** row too. Focus is always visible. No key-hint footers.
- **Type and motion.** One condensed display face for titles and menu rows, one clean sans for
  everything else (both bundled, not fetched). 150–250 ms eased slides and fades, lists staggering
  in; nothing bounces.
- **Sound.** Recorded UI sounds only (focus tick, select, back, a cash-register for buying
  nothing synthesized), mixed quiet. Sourced through the asset pipeline (ASSETS.md), with sign-off.
- **No clutter.** No taglines, no tips, no reminder text. Words only where they inform.

## Phones

Their own layout, either way up (front/phone.css; body.fr-phone from front/phone.ts, at the same
query: up to 760px wide or 540px tall). Rows at least 48px tall (32–38px sideways on the title, so every
row fits), steppers 44px, safe areas respected.
- **Upright:** the title menu sits low, in reach of the thumb, the city open above it; the
  wordmark top left, the character's card top right (thumbnail, name, cash, record).
- **Sideways:** the title menu fills the left side, centered, every row in view (an invite and
  Continue too); the wordmark signs the bottom right corner. Only the focused row shows its line.
- **Past the title:** the wordmark and card step aside; the screen's title is a bar along the top
  with a back arrow (tapping it goes back). Sideways, the panel on the focused row stands right.
- No 3D figure on a phone (front/portrait.ts): one WebGL city, not a city and a figure.
- The character builder keeps its own layout (body.fr-building).

## Screens

**Title.** GRIDLOCK over the drifting city. Any key or button opens the main menu.

**Main menu.**
1. **Continue**, at the top: back into the character's last game, by its name. One press puts
   you back in. Opened from a friend's invite link, **Join <code>** comes before it, with focus.
2. **Games**: your games, and starting a new one.
3. **Multiplayer**: find public games, join by code or invite link.
4. **Characters**: your roster, and the character builder.
5. **Settings**: audio, controls, graphics (the same registry as in game).
6. **What's new**: the changelog, as a screen with a badge when there's something unseen
   (replaces today's pop-up).

**Games.**
- *Your games*: the games this character has played in, last played first, by name (with code,
  mode, when they last and first played, and who's there now). Choose one to go back in. Each
  character keeps its own list with its save (lobby/characterStore.ts gamesOf); the count shows on
  their card.
- *New game*: its **name** (plain letters, digits and punctuation; left empty, it goes by its
  host's, "<host>'s game", whoever hosts it then: roomSettings.ts gameName), mode (each with its one-line
  description), **Public / Private**, player slots (2–6), the server settings. Start.

**Multiplayer.**
- *Public games*: a browser of every public game: its name, host, mode, players (n / max), how
  long it's been running. Filters: mode, hide full. Choose one to join.
- *Join with a code*: four letters, or a pasted invite link.
- Private games never appear in the list; their code or link is the only way in.

**Characters.**
- The roster: up to 5 characters standing on a street corner in the city, the chosen one lit and
  turned to camera; empty slots are silhouettes ("New character").
- The chosen character's record beside them: cash, bank, cars, properties, standing with each
  crew, felonies, deaths, time played, last played.
- Play, Edit look, Delete (hold to confirm).

**Character builder (full screen).**
- The character large, center-right; drag or the right stick turns them. The camera moves in for
  the category being edited (full body, upper body, face), lit like a studio shoot on a rooftop at
  dusk.
- Categories down the left: **Identity** (name with a dice roll, voice with a sample, body
  type), **Face** (skin, facial hair), **Hair** (style, color), **Clothing** (top, bottoms,
  shoes, hat: each a style, then its color), **Accessories** (glasses, chain, watch).
- Each category's options as a named list with rendered thumbnails; colors as a swatch row under
  the chosen item. Randomize (this category, or everything), undo / redo, Done.

## Public and private games

- A game is Public or Private, chosen when it's made; the host can switch it from the in-game Esc
  pane. If the host leaves, the longest-standing player becomes host.
- Public: listed in Multiplayer, and anyone can join while there's a free slot.
- Private: unlisted; join only with its code or invite link.
- New games are public unless the host picks private (each time: the choice isn't remembered).
  The host switches it from the pause menu's Online tab (game.ts `setPublic`); everyone in the game
  is told.
- The server keeps the flag in its game directory (server/gameDirectory.ts), not in the room's
  save: a game reopened after everyone left (Continue, Your games) comes back public, or private
  if the player's own list says it was private last time, its name sent again from that list too.
  Opened again by someone joining with its code, it isn't listed. `/api/rooms` lists public games with name, mode, host and
  running time; `/api/rooms?codes=A,B` lists those games whatever their privacy (Games › Your
  games). The lobby tells each player their game's name and mode (protocol `privacy`).
- The backdrop's light is a fixed late afternoon drifting toward dusk, not the clock of any game.

## Universe

The universe picker goes: the front end always loads Bayhaven. The other universes' packs stay in
the code for later; nothing in the front end names them.

## What the character builder needs that the game doesn't have

Today a look is six indices (skin, hair color, hairstyle, top color, bottom color, hat color)
on one box-built body (render/pedMesh.ts). A real builder needs new pieces in the ped model and the
look schema, each drawn in game exactly as in the builder:

- Body type (build and height).
- Facial hair (stubble, moustache, beard styles).
- Clothing styles: tops (T-shirt, hoodie, jacket, vest, shirt and tie), bottoms (jeans, shorts,
  skirt, suit pants), shoes (sneakers, boots, dress shoes), each with a color.
- Hat styles (cap, beanie, fedora) instead of one shape in colors.
- Accessories: glasses, sunglasses, chain, watch.

The look schema changes, so the save version is bumped and old characters are wiped (pre-release:
no migrations).

## Build order

1. Shell: title, live city backdrop, the main menu column, navigation for every input, universe
   picker gone.
2. Public / private games, the public games browser, join by code or link.
3. Games: new game options, recent games, the Continue card.
4. Characters: the roster screen and record.
5. Character builder screen on today's look options.
6. Builder content: body types, facial hair, clothing and hat styles, accessories (model + schema).
7. Settings and What's new screens; UI sounds.

Done: 1–6, What's new, and Settings (audio, graphics, keyboard and controller bindings, saved
under the keys the game reads: VOLUME in audio/sound.ts, QUALITY_KEY, PERFORMANCE_KEY, and the
Bindings / Pad stores), and the UI sounds (front/uiSound.ts: recorded CC0 clicks, ASSETS.md, at the
game volume). A controller drives every screen; a text row's `padAct` stands in for typing (the
code picker, screens/codePicker.ts; a rolled name in the builder). Code: client/front (menu, backdrop, screens, launch, and
builder/: the stage, categories, draft with undo), render/cityScene.ts, client/lobby.ts. The
wardrobe is shared/packs/wardrobe.ts (box pieces per body part; add to the ends of its lists);
render/pedDress.ts turns a look into geometry for pedMesh.ts, so the builder, the portraits and
the game draw a character the same way. Saves are v3 (characters from before were wiped).

## Decided (2026-12-02)

- New games are **Public** by default.
- The backdrop is the **live city**.
- The builder gets **all** the new pieces above (clothing and hat styles, body types, facial hair,
  accessories), to a AAA bar: the current builder is the weakest part of the game.
- Build order as above: menus and multiplayer first, then characters and the builder.

## Still open

- Characters live in the browser today (local storage): a player on another device or browser
  starts over. Accounts are out of scope here.
