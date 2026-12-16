# Plan: from sandbox to a city you build a life in

Agreed with the user on 2026-11-23. Killing stays part of the game but isn't the main loop: the main
loop is building an empire (money, property, standing with the gangs). Work goes milestone by milestone;
each ends playable, tested and pushed. Ask the user before starting the next milestone.
At Update 639 (December 15, 2026), see [Status](STATUS.md) for the current architecture and
Branches 00–03, [Sprint](SPRINT.md) for the queue and [Roadmap health](ROADMAP-HEALTH.md) for
the 37 active cards. The [release history](../src/client/changelog.ts) records shipped features.
Finished items, and the parked Redrock and Dallas work, are in docs/PLAN-DONE.md (moved 2026-12-06).

## A. Find the work (small) → done, see docs/PLAN-DONE.md

## B. Money you can keep (medium) → done, see docs/PLAN-DONE.md

## C. Cell phone (medium) → done, see docs/PLAN-DONE.md

## Gas stations (asked 2026-11-23; done) → done, see docs/PLAN-DONE.md

## D. Businesses that matter (medium) → done, see docs/PLAN-DONE.md

## E. Tag (small; done) → done, see docs/PLAN-DONE.md

## F. Going into buildings, in place (large)
Walk through a door and the roof fades away: the floor plan shows from the same camera in the same
world, so friends see you inside and the city keeps running around you.
- F0. Design note (before code): docs/INTERIORS.md (written 2026-11-23; waiting on the user's two
  decisions: who sees inside, which buildings open).
- F1-F3 done (walk-in ground floors, the bank and precinct plans, upper floors): see docs/PLAN-DONE.md.

## Shop robberies (asked 2026-11-23; done) → done, see docs/PLAN-DONE.md

## H. Jobs with teeth (started 2026-11-23; story and cast in docs/STORY.md)
H1 first pass done: voiced calls (packs/calls.ts; clips by `npx tsx scripts/voice-calls.ts` with the
workbench voice tools) played as comic bubbles beside you through a payphone or cell line
(hud/talk.ts, audio/phoneVoice.ts): Benny's welcome on a newcomer's cell, each boss's introduction,
briefs per job kind, done / blown calls, busy and nothing-on. H2-H4 next.
Goal: payphone jobs need richer interaction, such as comic-style speech bubbles and scripted,
crime-sandbox-style mission scenes.
Today a job is one of five fixed kinds with a one-line brief in a banner.
- H1. The call: answering a payphone (or the cell) plays a short scripted exchange in comic speech
  bubbles: the gang's boss (a named character per gang, their own voice in the writing) and your
  replies, typed out, Enter / E / A to move on. You can still move while it plays (shared world, no
  pause). Hanging up mid-call turns the job down.
- H2. Scripts: a job is a list of steps in packs/ (nouns), run by engine verbs: go to, collect,
  kill, steal, deliver, destroy, survive, wait, follow, escort, defend, and `say` (the boss rings
  mid-job, or a bubble over someone in the world: the mark taunting, a lookout yelling). Steps can
  branch on what happened (the mark got away, the car's damaged).
- H3. Teeth: twists the script can throw (an ambush, the mark bolts in a car, a cop tip-off with
  stars, the package is a bomb on a timer, a double-cross by the giver); failing costs respect, and
  blowing a job badly can get a crew sent after you.
- H4. Story chains: each gang has a run of scripted jobs that unlock as they respect you more and
  end in a big job with a payoff (cash, a perk, the gang's turf going friendly); random odd jobs
  stay in between.

## I. Getting airborne (asked 2026-11-26)
Vehicles can leave the ground when they hit the right thing at speed: a ramp, a curb or a car taken
at an angle, a raised road's edge, a bridge hump. Today car physics is flat (alt is helicopters only).
- I1. A vertical axis for wheeled vehicles in shared physics (height, vertical speed, gravity) with
  launch from sloped surfaces and hard hits, flight that keeps its heading and spin, and landings
  that hurt in proportion to the drop (damage, bounce, a lost wheel's worth of grip).
- I2. Things to launch off: ramps and jump spots as city props (packs: shapes and where they go),
  loading docks, parked trucks with lowered tailgates.
- I3. The view and sound: shadow left on the ground under a car in the air, the camera pulling out
  with height, a landing thump; other players see it (alt in the snapshot, as helicopters do).

## Monster truck (asked 2026-11-26; done) → done, see docs/PLAN-DONE.md

## J. Highways (asked 2026-11-26; removed) → done, see docs/PLAN-DONE.md

## K. Trains (asked 2026-11-26; Bayhaven done, Redrock nouns with the Old West session) → done, see docs/PLAN-DONE.md
Not yet: riders other than players.

## Casino (asked 2026-11-26)
A walk-in casino (world/interiors.ts layout): gaming floor, cashier cage, security; games to play with
your money (cards, wheel, slots, kept simple and readable from the top-down view), house edge in the
pack's numbers; a heist hook later (the cage and the vault, like the bank).
Built (2026-11-27): rules in shared/games (cards, poker + pokerAi, house), tables placed by
world/tables.ts from packs TABLES / VENUES / FRIENDS, run by server systems/cardTables.ts,
cardPoker.ts (seated NPC players, cheats, call-outs), cardInvites.ts (gang invites, friends), shown in
the pane by client hud/cardTable.ts. Bayhaven: the Golden Anchor (verb 'casino', plan 'casino'),
three gang back rooms, Walt / Dee / Lenny's yard games. `npx tsx scripts/cards.ts`, `scripts/tables.ts`.
Redrock's saloons get theirs from the Old West session (a VenueSpec on layout 'saloon', mix: true).
Decided with the user (2026-11-26):
- Games open in the slide-in pane, the same pattern as the shops.
- Bayhaven's casino: craps, slots, roulette, blackjack, Texas hold'em.
- Redrock's saloons (the casino of the western): 5-card draw, 5-card stud, twenty-one, faro,
  hazard; not every saloon has every game, a bigger saloon more of them (mix and match).
- Bayhaven: gang-run poker games, mob style, high stakes, invite only the first time.
- Bayhaven: house games with civilian friends (buddies in a garage, not gangsters): you meet them,
  call them up for a game, or they invite you.
- Poker AI gets better as the stakes rise: a garage game isn't hard but doesn't pay much.
- Cheating (a pack switch, on in the western, switchable in Bayhaven): slip in an ace, stack the
  deck on your own deal, peek at the cards of the players next to you. Caught: the man across stands,
  draws and shoots you dead. AI cheats too, rarely; call one out: right, you draw and kill him, no
  shootout; wrong, a shootout. Cheating mustn't be rampant.

## Scopes decide the aim zoom (asked 2026-11-26; done 2026-12-04 by "Weapon components and a gunsmith screen" below: an optic part's `zoom`) → done, see docs/PLAN-DONE.md

## G. Mobile (started 2026-11-29)
The user wants the game playable on a phone, using mobile best practice for this kind of game, without
a gamepad drawn on screen (a visible pad only ever as a testing aid) and without changing desktop play.
No app install or radio re-encodes unless asked.
- G1-G3 done (the lobby on phones, touch play, the phone HUD): see docs/PLAN-DONE.md.
- G4 done (2026-12-09, #548-#552): touch play in first person and the chase view. The right thumb
  drags to look (Input.touchLook), a fire button fires (game/touchFire.ts), a camera button switches
  views. Walking follows the camera. Driving behind the car (game/analogDrive.ts): in the chase view
  the left thumb is gas and brake and the right thumb steers, pulled down for the handbrake; in first
  person the left thumb steers on a curve, easing off at speed. Top-down still points where to go
  (game/pointDrive.ts). A steering wheel under the right thumb (#551) was tried and reverted (#552).
- Next: pausing and reconnecting when the app is backgrounded; mobile graphics defaults; climb and
  descend for aircraft on touch; tuning look and steering sensitivity from play on a phone.

## L. Bonnie & Clyde proof of concept (started 2026-11-29; branch bonnie-clyde-poc) → parked (Dallas), see docs/PLAN-DONE.md

## M. A living city: people with lives, buildings with owners (asked 2026-12-02) → done, see docs/PLAN-DONE.md

## N. Inventory (asked 2026-12-02; done) → done, see docs/PLAN-DONE.md

## Performance pass (asked 2026-12-04; started 2026-12-04, alongside feature work)

Order: Worker A takes the splash screen first. QA/QC measures a baseline of the running game
(numbers, no fixes) and ranks the hotspots. The hotspots then become items for the workers (code)
and the artist (glb sizes, triangle budgets, instancing), interleaved with feature work. Every perf
item reports before-and-after numbers measured the same way. The tester checks nothing regressed.

- **Splash screen load time.** The user wants the splash (front) screen to come up quickly. Measure
  cold and warm load to first interactive frame: bundle size and split, what the front loads
  before it can draw (models, the character's 3D figure, fonts, audio, room lists, /api calls),
  and lazy-load anything the menus don't need. Set a target and add a check that guards it.
  - Load pass 2 (2026-12-15, #634): three.js in its own chunk (cached through updates); the
    changelog (285 KB) fetched after the menu (front/news.ts), What's new and Roadmap on demand;
    the city's code downloads alongside the scenery models, not after them; the build writes
    .br/.gz copies the server sends (scripts/compress.mjs, server/httpFiles.ts encodedFile); the
    title's graffiti waits until after the first frame; the reveal holds at most 9 s, and 2 s once
    the city has drawn (front/titleOpening.ts); the game's code and models download after the reveal;
    a load bar (front/loadBar.ts) and an upright layout (index.html). front-budget.ts now 1,400 KB
    and guards the changelog. Measured as a phone on 4G (no GPU): menu code ready 2.0 s → 0.75 s,
    scenery models 3.8 s → 2.7 s, before the reveal 4.4 MB → 2.5 MB on the wire (JavaScript 2.4 MB
    → 0.7 MB).
  - Next: the city build itself (generateCity and the buildings, about 5 s of the remaining work
    without a GPU) in a Web Worker (L2), and a time-to-menu check run as a throttled phone.
- Then the game itself: frame time in the busiest districts in each view, server tick cost with
  6 players, memory, glb sizes and draw calls, snapshot size and bandwidth.
- Candidate (Perf, 2026-12-06): the client's per-frame matrix pass costs about 6 ms over about
  12K objects, on both maps. Not assigned.
- (done #435) Wide-map server tick → docs/PLAN-DONE.md.

## O. Roadmap (asked 2026-12-02; to pick up next, in this order)

See the [December 12 roadmap health report](ROADMAP-HEALTH.md) for all 56 player-facing
cards, including finished features and the remaining work on each system.

- **Quick wins** (2026-12-04): when an agent finishes a big task, it takes the next of these
  small asks before starting another big one. The user's own requests come first:
  3. Map: owned services (a ranch, say) get the green "yours" ring (hud/placePins.ts).
  4. Repo: normalize server/game/room.ts to LF line endings.
  5. Swifty errand robots starting beyond their 60–110 m range (server/game/systems/rovers.ts).
  6. The objective box covers the inspector's name and Activity rows (found by the tester).
  - (Worker C's front-labels walk, 2026-12-06) Controls: the "Action: get in/out..." label is cut off
    at 1024x700.
  - (Worker C's front-labels walk, 2026-12-06) The title menu scrolls once an invite row shows.
  - (fixes/boom-sounds, 2026-12-06) The molotov's glass smash is made in code (src/client/audio/glass.ts).
    The fire whoosh is the recorded CC0 `flame` (Freesound 260554). The user dislikes code-made sounds,
    so swap the smash for one recorded CC0 glass-break (Freesound, id in ASSETS.md): make the `glass`
    voice load the file and delete glass.ts.
  - (Worker B and the integrator, 2026-12-06) CI-only flakes: scripts/bums.ts ("out of every camp's
    reach bums still turn up") and indoors ("the car stopped outside the door", 21.7 m) each fail now
    and then in CI and full runs but pass every time locally. Find the order or timing dependency.
    Until then, the coordinator counts a run whose only failure is one of these (passing locally on
    that sha) as green.
  - (done #453) Trailer homes hooked into the trailer-park lots → docs/PLAN-DONE.md.
  7. A person a paramedic revived still reads "killed by <player>" in the inspector.

- **Performance, sprint 2** (2026-12-04, from docs/PERF-BASELINE.md, which has the evidence and
  file:line for each): spread the hourly work over ticks (fix 6); prune the census at midnight so
  the save stops growing (fix 5); a cheaper shadow pass, re-measured after the draw-distance and
  street-prop fixes (fix 8); merge vehicles' static parts per material (fix 9); server NPC level
  of detail and no allocation in collision near() (fix 10); listing photos rendered small and graded
  in a worker (fix 11); compass skips unchanged frames (fix 12); tow-truck and transit markers sent
  only on change (fix 13). Load time (the perf agent's table L2–L5): generateCity plus ground, water
  and rail in a Web Worker (L2); the first frame's uploads and shadow programs warmed behind the
  veil (L3); the game chunk evaluated when idle or split (L4); three.js in a chunk of its own (L5).
  (Closed 2026-12-04: the warm menu's 50–110 ms "regression" was the previous page's unload in the
  measuring tool, not the game; front-load.ts now settles on about:blank.) The menus still hitch for
  260–440 ms a few times after the city appears: the unsliced pieces in render/cityScene.ts:78–97
  (StaticWorld, GameTables, Interiors, the view block) could get steps() too. (The GLBs are already Draco.)
- **Police sweeps of the homeless camps** (idea, 2026-12-04; the user thinks it could be
  interesting). From time to time the police clear a camp: residents scatter, their shelters are
  taken down, and the camp comes back over the following days. Open questions for the design:
  how often, whether the player can watch, help or hinder, what happens to residents' things, and
  how it ties to wanted level and district mood. Not started; needs a design round with the user.
- **Black squares on a badly damaged vehicle** (tester, 2026-12-04): a damaged (not wrecked)
  ambulance showed two large flat black squares at about wheel height, one floating off the body.
  Not caused by the tire fix (#320): the artist rebuilt the ambulance wrecked and intact and both
  draw clean. Likely a damage effect (under-hood smoke at damage 2+, rim sparks, tire fire) drawn
  without its soft texture. Needs a live, badly hurt ambulance to reproduce.
- **Full code review of the codebase** (asked 2026-12-04; the integrator does it; started 2026-12-04 in its idle time, findings in docs/CODE-REVIEW.md). A read of the whole
  code base against the team's standards: best practices; no monolith files (about 300 lines at
  most, the registry pattern for modes and kinds); no duplicated code, methods, classes or data;
  nouns and verbs (packs in src/universes/* hold names, numbers and looks, and the engine never names
  a pack's ids). Output: a ranked findings list with file:line, what's wrong and a suggested fix,
  grouped into work items. The integrator reports and doesn't fix; the coordinator turns the
  findings into backlog and sprint items for the workers and the artist. Already known: game.ts,
  room.ts and phone.ts are over the size limit (the split pass in "Returned to the backlog").
  Once this review is complete, the integrator also code-reviews every branch sent to it for merge,
  against the same standards (see docs/TEAM.md).
- **Industrial wall kit in one mesh per tile** (perf agent, 2026-12-04): #325's kit parts add an
  instanced mesh per tile per kind (+245 draws at eye level). Merging them per tile would cost about 50.
  Do it after the eye-level draw distance lands, if the guard still shows a cost.
- **Box-built low props cull at 240 m** (QA, 2026-12-04): stop signs, dumpsters and Redrock's barrels,
  crates and troughs get the 450 m pole distance because the near test only reads model pieces
  (breakables.ts:84). A small extra saving.
- **Line-ending rule for the repo** (QA, 2026-12-04): there's no .gitattributes and core.autocrlf is
  false, so an editor that saves a CRLF file as LF makes git show every line changed and every other
  branch conflict (it happened to server/room.ts on the rent fixes). Pick one rule and add a
  .gitattributes, renormalizing in one commit when no branches are open. Replaces the quick win
  "normalize room.ts to LF".
- **Talk polish from the tester** (2026-12-04): in first person within 1 m at 1024×768 the talk card
  sits on the hotbar (card 651–727, hotbar 686–750; keep it above .hud-hotbar as the prompt is); on
  desktop a bubble on the right covers the cash and level (DESK_TOP 64 clears only the compass; the
  right column runs to about y 140); the inspector doesn't say "Knows you" until a feeling exists.
- **Free GPU memory when a city build fails** (QA, 2026-12-04): Stage.dispose() calls
  renderer.dispose(), which in three 0.170 only drops bookkeeping; the partial city's buffers and
  textures stay on the shared context. Dispose each geometry, material and texture (and
  scene.environment) first. Only matters on the failure path.
- **Touch buttons over the compass** (tester, 2026-12-04, pre-existing): in touch play the round
  pause, phone and chat buttons and "LV 1" sit on top of the compass strip.
- **Talk checks skipped in Bayhaven** (QA, 2026-12-04): scripts/meet.ts (about line 125) needs a
  civilian archetype with `talker`, and Bayhaven has none, so the "talks their own lines" and
  "scared talker turns wary" checks are skipped silently. Pick any talker, or fail when none is found.
- **Game mode checked per universe** (QA, 2026-12-04): server/lobby.ts:200 checks a hello's mode
  against the lobby's installed universe's MODES, not the room's universe. The ids match today; a
  mode only Redrock has would become free roam. Use the room universe's modes.
- **Arcade games run slowly** (the user, 2026-12-04): play on the cabinets feels slow.
  The perf agent's profile (2026-12-04, notes: side-session-notes/perf-arcade.md): the slowness is
  the arcade room, not the cabinet games. Inside it the game runs at 14–16 fps (52–59 on the street);
  on a weak machine the game clock also slows. Causes, ranked: (1) render/arcadeFace.ts:110 redraws
  and re-uploads about 22 live cabinet screens 10 times a second (about 225 texture uploads a second,
  50–54 ms GPU a frame). Fix: tick only near, in-view screens a few at a time, one shared canvas per
  room, stop while a box is open. About 15 → 55 fps. (2) The city still renders behind the game box
  (12–14 ms CPU); render it once on open, then rarely. How it looks behind the box is the user's
  call. (3) arcade/screen.ts:132 clamps a frame at 0.1 s, so slow frames lose game time; clamp at
  0.25 s (one line). (4) Two-player lockstep runs at the slower machine's pace; 1–3 fix it. Low:
  cache Holeshot's per-frame rectangles (moto.ts:67). The cabinet games themselves cost under 1.2 ms.
- **Arcade screen too small** (the user, 2026-12-04): a cabinet's game opens in the bar games' box
  (hud/tableRoom.ts) and uses too little of the screen. Use the space: the game as large as the
  window allows, at its own aspect ratio, on desktop and phone.
- **Cabinets closer to the user's own games** (the user, 2026-12-04): the off-road racer cabinet
  is a lighter port of MUDLINE (about 1,700 of its 6,900 lines; the WebGL track renderer, the shop,
  garage and longer tracks were left out) and the delivery run is rebuilt in 2D from Paper Route's
  data (a Godot game, so no code carried over). How close each can get to its source game, and at
  what cost, is to be worked out first (the integrator compares them).
  The integrator's comparison (2026-12-04, notes: arcade-sources-research.md): the racer (about 930
  lines) is MUDLINE's sim, AI, painter and 4 of its 12 core tracks nearly line for line; the delivery
  run (about 640 lines) takes Paper Route's numbers, hazards and rules but no code. Proposed:
  MUDLINE closer in about 800 lines over 3 slices (cabinet sound plumbing with MUDLINE's sounds,
  which unblocks sound for every cabinet; 4 more tracks; a vehicle pick), then suspension and sand
  and an upgrade pick; skip the WebGL track, 3D models and seasons (a close clone is 2,500–3,000
  lines). Paper Route: bring its feel and screens (arcing papers, a real jump, analog speed, solid
  scenery, the week ending on Sunday, the results card, sound) in about 600 lines over 2 slices,
  keeping our own look and rules, because its route game is itself a tribute to a specific arcade
  game. A one-sided street and the angled look are the user's call.
- **Job titles don't match workplaces** (tester, 2026-12-04, pre-existing): for example a butcher at
  Northgate Threads (a clothes shop) and a social worker at a restaurant.
- **Fire looks flat at eye level** (the artist, 2026-12-04): the particle layer (render/particles.ts)
  draws flat horizontal quads made for the top view, so in first person and chase view every fire,
  the camps' burn barrels included, shows flat orange discs instead of flames. Possible fix: a small
  additive flame mesh (crossed quads or a cone, flickered) shown at eye level only. About half a day.
- (done #334, except rate limits and the room cap) **Code review: no safety net at the server's edges** → docs/PLAN-DONE.md. Still open: no rate limits and no cap on room creation.
- **Code review: a corrupt or older save loads as empty and is then overwritten** (the integrator's
  review, 2026-12-04, high, progress loss): persist.ts:78 and :104. The corrupt-save case is IN SPRINT 1
  before rc-1 by the user's call (Worker B, on perf/saves-off-tick); done #333 (the last good save opens
  and the damaged one is kept). The older-version case is intended:
  before release, a save version bump wipes saves. Stash and zoo changes also wait for the 30 s autosave.
- **Code review: progress comes from the browser** (the integrator's review, 2026-12-04): cash,
  garage, gear and fate ids are read from browser storage, so they can be edited; saveProgress drops
  tack (characterStore.ts:120).
- **Code review: copied money logic** (the integrator's review, 2026-12-04, should): "charge cash
  then bank" about 11 times, 4 payrolls, 3 ways to pay later; one money module would replace them.
  A reset loses held Sellow offers.
- **Code review: tow-truck ids in the engine** (the integrator's review, 2026-12-04, should):
  'towtruck', 'wrecker' and 'yardtractor' are named in 6 engine files, and about 1,000 lines of tow
  code sit in the generic driving AI (nouns and verbs).
- **Code review: the cheat console is open to every player** (the integrator's review, 2026-12-04,
  high): consoleAccess returns true (console.ts:15), and commands can target other players. Who
  should have it (host only, dev builds only) is the user's call. Since #391 its output is private and
  since #401 every cheat is announced and the game marked "Cheats used"; access is still open to all.
- **Code review: chopping another player's car is a money farm** (the integrator's review,
  2026-12-04, high): the chop pays out while the owner's garage still re-delivers the car
  (economy.ts:262).
- **Street props: piece looks** (QA, 2026-12-04, from perf/street-props): `vertexColored` and
  `PropPiece.material` are now only a lamp marker (breakables.ts:65). Possible fix: a
  `look: 'solid' | 'lamp'` field and drop the unused material.
- **Stop-sign face batch never culls** (QA, 2026-12-04): it spans the whole city, so it costs one
  draw in every shadow pass. Small; leave it unless profiling flags it.
- **Title menu at small windows** (tester, 2026-12-04, after #328): at 800×600 the cut rows are
  fixed by front-credit (tester, 2026-12-04); at 1280×800 What's new needs a scroll with no hint. Also to decide: the news card is hidden
  below 1100 px wide (and on phones); should it show there?
  Also (Worker A, 2026-12-04): at 375×812 the figure's head covers the Settings and What's new rows.
- **Create character is below the window on a laptop** (QA, 2026-12-04, from front-menus): at
  1280×800 the character builder (a new player's first screen) has 752 px of rows in a 532 px
  column, so "Create character" sits below the window with the scrollbar hidden. Possible fix: a
  fade or arrow at the column's bottom when it overflows, or tighter builder rows at max-height 880.
- **A Bayhaven word in an engine comment** (QA, 2026-12-04, from camps-look): ai/commute.ts:56 says
  "A camp under the L"; make it "A camp (world/camps.ts)".
- **Save capture tick on an aged room** (the perf agent, 2026-12-04, after saves-off-tick): the
  capture (roomSaver begin, room.ts:943) is now the worst save tick, 23–29 ms on an 8-day room (a729a856). Encode
  the rest in slices too and copy the census in slices: about 23 → 5 ms.
- **Saves follow-ups** (QA, 2026-12-04, from saves-off-tick): residentNow copies r.job but not r.side,
  so a second job's change during encoding can mix moments (rare, harmless); setHabits/setOutings walk
  all ~6,200 residents and spots(city) runs on each mid-game newcomer hire, on the tick; commitSave
  doesn't fsync the directory after the renames (.bak covers it).
- **The hourly hitch is now Activities and Population** (the perf agent, 2026-12-04): with saves off
  the tick, the hourly spikes are Activities (up to 128 ms) and Population (86 ms) on a fresh room.
  Needs its own profile first.
- **/evict and /layoff skip households with a car** (tester, 2026-12-04, from camps-look, dev tool
  only): housing.onTheMove counts occupiedLot, which is the home lot for car households
  (householdParking.ts:105), so they always read "out in the street just now". Possible fix: count
  occupiedLot only when it isn't their home lot.
- **Camp people walking home read "Walking to destination"** (tester, 2026-12-04, pre-existing): the
  camp's returning line only shows for someone brought in at the mouth. Give the returning commute
  the camp's says.returning.
- **Code review: the tack store's Feed & care rows can't be bought** (the integrator's review,
  2026-12-04, high, broken now): BuyKind has 'goods' twice (protocol.ts:41/43), so every 'goods'
  buy goes to the item shop (room.ts:469) and the tack store answers "Not sold here." Needs a
  protocol bump.
- **Code review: world generation uses cos/sin/hypot** (the integrator's review, 2026-12-04, high,
  found by reading): against the determinism rule; at lotgen.ts:400 parkClear decides whether the
  city's RNG draws a tree, so a Safari client could build a different city from the server's.
- **Code review: entity rows read by bare index** (the integrator's review, 2026-12-04, should):
  49 places in the client; a slot means different things per kind, and vehicle slot 13 holds two.
- **Swiftbox order polish** (QA, 2026-12-04, from compass-orders): `asked` is never cleared, so after
  stepping out and back in the robot doesn't text again before the 180 s refund; the 180 s in a
  vehicle starts while the robot is still far away, so a player driving to meet it may be refunded
  first (start it within 25 m instead).
  Also (Worker A, 2026-12-04): from some spots the robot stalls short of the player (38 m off behind lot
  buildings for 300+ s); fixed on fixes/compass-orders by a 10-minute / 3-minute-no-progress cap. Edge
  (QA): on the tick the cap hits, a robot already within handing distance refunds instead of handing
  over; check the handover before the give-up.
- **Server safety net follow-ups** (QA, 2026-12-04, from server-safety-net): a player whose own
  position becomes NaN stays stuck and the same system fails every tick (put them back at their last
  good spot or a spawn); during the 8 s of shutting down after a crash the lobby still accepts joins
  and can reopen a room (a `closing` flag answering "The server is restarting"); no script checks
  that a crash really saves every game first (a server-edges case for it).
- **Compass under the job card crowds the HUD** (tester, 2026-12-04, from compass-orders): at 375 wide
  it crosses "LV 1", the level bar and the stars; at 800 wide it meets the bank line. At 375 the job
  card also covers the clock and cash (probably pre-existing).
- **Order refunds go to the bank** (tester, 2026-12-04): Swiftbox orders are paid in cash but every
  refund lands in the bank, and leaving with an order out refunds silently (no text).
- **Code review: Bank screen loses mouse clicks** (the integrator's review section 3, 2026-12-04, must,
  found by reading): while the phone's Bank screen is open, draw() runs every frame and rebuilds the
  row buttons (hud/phone.ts:243, 373-380), so clicks are lost; keys and pad work. Redraw only when
  cash or bank changes.
- **Code review: GPU memory grows over a session** (the integrator's review, 2026-12-04, should):
  dropVehicle never frees the cargo-door and windscreen geometry; upper floors free only materials and
  dispose the shared GLASS material (interiors.ts:294); plain buildings' rooms are kept forever.
- **Code review: pack names in the client** (the integrator's review, 2026-12-04, should): about 35
  sites, e.g. 'wrecker' in vehicleMesh.ts:336 (other universes' tow trucks get no lift fork), and
  "Bayhaven Vehicle Impound", "Bayhaven Mobile" and "Harbor Trust" shown in every universe.
- **Code review: client clean-ups** (the integrator's review, 2026-12-04): unguarded server ids throw
  in the frame loop and inventory (weaponIndex); 13 copies of esc() and 12 money formatters that round
  differently. CLAUDE.md names src/client/lobby/whatsNew.ts, now front/screens/whatsNew.ts.
- **Zoo staff stick at the zoo's east fence** (tester, 2026-12-04, pre-existing, major): staff pin
  against the fence near x≈946 in the keepers' yard for hours, some "Walking to work" all shift and
  never home after it. Likely the walk heads for the lot's east street side, not the gate (874,1088);
  route zoo staff through grounds.gate. Repeat: cheat money 900000, time 10:00, tp 939 1009, buy the zoo.
- **Every newcomer hired at one place is the same person** (tester, 2026-12-04, pre-existing): same
  surname, age and sex (serviceRoster.hire() uses 20+lot%30 and lot%2). Draw them from the Rng.
- **A play link to a saved room that isn't open shows a black screen** (tester, 2026-12-04,
  pre-existing): "No room called X." goes to the hidden #fr-error; show it on the title or reopen
  the room as Continue does.
- **Sellow lists homes that aren't for sale** (tester, 2026-12-04, not yet checked on staging): buying
  home:2490 or home:2523 answers "That home isn't for sale."
- **Smarter tests** (the user, 2026-12-04; after rc-1 ships, the user's call): stop running every
  script on every push. (1) Each test script declares the code it covers (a manifest); CI and builders
  run only the scripts whose covered files changed. (2) The full suite runs nightly and on every
  release candidate before main. (3) Game code uses game time, never the wall clock (12 server game
  files read performance.now() or Date.now(), including the AI brain, foot navigation and manoeuvres),
  plus a check that keeps it out; that ends machine-speed flakes like burnout.ts and stalker.ts.
  (4) Split CI scripts across parallel jobs. Integrator builds 1, 2 and 4; Worker A does 3.
  Worker A's finding (2026-12-04): population think timers use Math.random (factory.ts:16) on top of the
  wall-clock AI budgets, so every script that depends on passers-by or traffic is nondeterministic; seed
  them from the room's Rng as part of (3). Another load-dependent flake is still in npm test: run 47464385284 on b46cee75
  failed, and the per-script rerun reproduced nothing, so no script is named. Annotate from the first run. Worker A's option: a test-only deterministic mode (fixed work
  counts instead of the wall-clock budgets, think timers from w.rng), set only by scripts; the perf
  agent should look at it. burnout.ts and stalker.ts were made deterministic on an empty street (b46cee75).
  Parts 1, 2 and 4 built (chore/smarter-tests): scripts/tests/manifest.mjs lists each CI check and the
  files it covers; scripts/test-all.mjs runs them (each in its own empty save folder, keeps going,
  annotates each failure from that run); CI plans the checks a push needs and splits them over up to
  four jobs; every check runs nightly on staging and on rc-* tags. There is no nightly run until
  checks.yml reaches main (GitHub runs schedules only from the default branch), so from rc-2 on. The
  coverage globs are hand-written: a file a room or the city reaches that no list names runs every
  engine check, so a gap costs time, not coverage; widen a list when a nightly run catches what a push
  missed.
- **Continue's pane names the owner twice** (QA, 2026-12-04): "Back into Madison Zhang's game (code
  KACC), where Madison Zhang left off" reads better as "where you left off".
- **Code review section 5, scripts and CI** (the integrator, 2026-12-04; docs/CODE-REVIEW.md §5, 3 must
  / 20 should / 10 nice): (1) Fixed in #594. The suite runs service-shifts in both Bayhaven and
  Redrock to cover Bayhaven handoffs, relief and the recovery operator's return. (2) bums.ts:
  flagsOf returns -1 for a missing row, so "he's peeing" passes even when the bum is absent. (3) Fixed
  (chore/smarter-tests): persist.ts reads GRIDLOCK_DATA on each save, so scripts that set it after their
  static imports (smoke.ts and 12 others) no longer touch the real ./data, and the runner gives every
  check its own empty save folder. Also: the check helper is copied 106 times with no shared harness.
  Fold into Smarter tests.
- **What's new detail can't be scrolled with a controller** (Worker A, 2026-12-04): fixes/rc1-front made the
  detail pane scroll with the mouse wheel only; a pad player can't reach long entries' last lines.
- **Hospital ambulance parks across the front door** (tester, 2026-12-04): a player who respawns inside and
  waits for a Swiftbox order may get a refund because the robot can't get in.
- **Menu polish from #335** (QA and the integrator, 2026-12-04): Enter/A on an opened update line could
  close it; the "Every update" subtitle could read "335 updates since Dec 2"; with the mouse resting over a
  list, a key jump hands focus to the row that slides under the cursor (ignore hover until the mouse
  moves); the right-stick panel scroll speed depends on frame rate; text rows take focus but do nothing.
- **Reset follow-ups** (QA, 2026-12-04): move clearStartedOver's Holdings building out of room.ts into
  startOver.ts; at open, also collect keys from registry owners, firms, zoos and housing (a character with
  holdings but no profile is only cleared on next join); firms.release should call onChange so other
  phones update; zoo release keeps ticket/today/yesterday, so a new owner sees the old owner's numbers.
- **Voiced 'meet' briefs for the gang callers** (the integrator, 2026-12-04): no gang caller (Nico, Lupe,
  Declan, Danny, Eleni) has lines for the Sit-Down (kind 'meet'), so phones can't offer it until they do.
- **Red halo streak through lit signal lenses at night** (QA, 2026-12-04, pre-existing): a flat red halo
  disc shows as a thin horizontal streak from street level.
- **Tighten the draw guard's triangle limits** (perf agent, 2026-12-04): after street props, eye level draws
  about 2.5 M triangles against limits of 5.2 M (top) and 6.6 M (eye level); the agent offers about 10% over the
  new counts.
- **Hold-to-confirm runs on frame count** (tester, 2026-12-04, pre-existing, menu.ts): it adds 1/60 s per
  frame, so Delete and Start over take about 4.6 s at 20 fps and over 40 s in a busy tab. Count real time.
- **A dev cheat to skip or finish the Swifty story** (tester, 2026-12-04): a new character's "Four Minutes"
  blocks payphones, and every server restart resets the story, so payphone jobs can't be reached quickly in
  testing.
- **Capture the shared dev server's output** (coordinator, 2026-12-04): the :5228 tsx watch logs only to a
  detached console, so a crash's stack trace is lost. Log to a file the team can read.
- **input.ts is 438 lines** (Worker A, 2026-12-04): over the ~300-line ceiling; split it (pointer, keys,
  pad) when it's next touched.
- **Busts can't be tested in play** (tester, 2026-12-04): `cheat wanted 1` drops to 0 on the next tick unless
  police see you (level 1 is exactly heat 10), and a nearby officer never engaged. Set heat a little above the
  line and reset seenT; a bust/jail cheat would help.
- **Character card shows "One Lif"** (tester, 2026-12-04, pre-existing): the Rules value is cut off at 1280×800.
- **Start over gives no confirmation** (QA, 2026-12-04): for a character with little, the screen looks the
  same after the reset; a short line such as "<name> is starting over." would confirm it.
- **Rounded character forms rolled back** (the user, 2026-12-04): the user didn't like the Blender body
  forms on people (b8f410ec, street audit P2) and asked for the blocky box pieces back. Don't reintroduce
  rounded body forms without asking. (Rolled back in #346.)
- **CI misses the delivery-robot checks** (the integrator, 2026-12-05): scripts/rover-orders.ts and scripts/rovers.ts
  aren't in scripts/tests/manifest.mjs, so CI never runs them (the #349 map checks included). Add both (rover-orders
  weight about 8, a longer timeout), covering the server's roverOrders, rovers and roverMinds systems.
- **Card-table run-out wording** (QA, 2026-12-05): the away run-out notice has two colons (cardAway.ts:95). Suggested:
  "Out of time at {table}. Your hand stands (Dealer wins). Miss 2 more and you're cashed out."
- **A click through a closing screen may fire a shot** (Worker A saw it, 2026-12-05; the tester couldn't repeat it):
  after clicking Cash out at blackjack the pistol showed 14/45. Suspect input.ts:116-118: a first-person canvas mousedown
  fires once pointer lock is retaken as a screen closes. Untested with the mouse locked.
- **Stray-pad help names** (QA, 2026-12-05): before any pad is touched, Pad.name comes from the first standard device,
  maybe a stray, so the help may show the wrong family's button names until the real pad is touched.
- **Top camera at Normal sees past the no-spawn ring at speed** (Worker A, 2026-12-05): above about 30 m/s on 16:9,
  and sooner on ultrawide, the top view's leading edge passes the 85 m spawn ring, so cars can appear on screen.
  High and Highest are capped (#363); Normal isn't, because that would change the GTA2 camera.
- **Rain falls through things overhead** (the user's ask, 2026-12-05): rain comes straight through the
  elevated railroad tracks and anything else above the player (overpasses, awnings, bus shelters,
  roofs and canopies), so standing under cover still shows rain falling around you. Rain should stop
  at whatever is above: dry under the L and other cover, with the drops landing on top of it (and
  dripping off the edges, if cheap). Check which overhead pieces the rain needs to know about (a
  height map of cover per area is likely cheaper than per-drop tests) and the cost at eye level.
- **Walk styles** (implemented in [#682](GAITS-682-AUDIT.md), requested 2026-12-04): players choose how their character walks, about ten styles,
  and the character builder shows the walk as you pick it: some normal (casual, brisk, relaxed), some
  street (a gangster swagger, a slow roll), some silly (a strut, a waddle, a bounce), and a limp. Walk and
  run cycles both follow the style; it's part of the saved character and other players see it. Styles
  are pack nouns (a list of gait parameters), the engine poses them.
- **Traffic fades in at the send edge** (artist, 2026-12-04, after traffic-popin): about 50 vehicles per 90 s
  still appear at the 250 m send range. A short client-side fade-in (or a longer send range along the view)
  would hide it.
- **Far ground chunks: small leftovers** (QA, 2026-12-04, far-ground): far chunks also build their brush
  (Redrock bush draws; skip it at FAR_PX, add on refine); eviction counts only texture bytes (add a chunk
  cap); the land plane has no wet sheen.
- **Drive through fences** (the user's ask, 2026-12-04): players can drive through fences. A car hitting
  a fence at speed knocks that run down (panels and posts fall, with debris) instead of stopping dead, and
  the car loses some speed and takes a little damage. Check which fences are solid today (yards, the zoo,
  the airside fence, farm fences) and whether a few should stay solid (a prison or a heavy security fence).
- **Locked cars, lockpicking and hot-wiring** (completed in #667–668). Priced road cars have a
  persistent 35–95% lock chance based on value. Owners, keys and assigned drivers use the
  [access rules](VEHICLE-667-AUDIT.md). Players practice two separate skills. The chop shop sells
  a reusable tool. See the [skill audit](VEHICLE-668-AUDIT.md) for tuning and interruption checks.
- **O-Me payments** shipped in #670 on top of the [server ledger](PAYMENT-669-AUDIT.md) from #669.
  Players in the same room can send bank funds or request money, confirm the character and amount,
  approve or decline requests, add notes and page through private receipts. See the [O-Me audit](PAYMENT-670-AUDIT.md).
- **A speedway, after the east expansion** (the user's ask, 2026-12-05: "add a speed way once we finish the map
  expansion"). A motorsport complex out in the new rural east: a stock-car oval (banked turns, pit road,
  grandstands) combined with infield and outer road courses for open-wheel and GT-style racing, sharing
  the oval's straights the way real combined circuits do. Our own name and look, no real series or
  brands. Races players start and join, with lap timing and NPC fields; ties in with the tuning garage and
  street races. The original circuit racing is complete. Pit tuning and classes remain on the roadmap.
  - Done: slice 1, the site (#478), and slice 2, races (#481) (Worker E, 2026-12-06); cleaner AI
    passing (#517, TK, 2026-12-07).
  - What's left on races (the user, 2026-12-06: to the backlog, not now):
    - **Slice 3, the pit tuning stop and race classes.** Stopping in front of the pit garages opens the
      tuning garage (parts only, no paint). Races get classes (Stock, Sport, Open) from the tuned car's
      rating, so tuning decides which races you can enter. Until then any car can enter any race. The
      full plan is docs/SPEEDWAY.md "Slices" 3. Its code was started and discarded; start from the plan.
    - **The pit garages' interiors.** They are shells until slice 3 makes them the tuning stop.
    - **The speedway's buildings, an art pass.** E generated the stands, the race office, the pylon and
      the pit garages. Artist 3 was to polish them if they fall short of the style guide, and never got to
      it. Unassigned art.
    - **Street races** shipped in #665–666. The phone lists the routes supported by each Bayhaven layout.
    - Known limits that are calls, not bugs: a standing start, not a rolling one; only the best-laps board
      is saved; snow stays off the track; NPC traffic doesn't drive onto the track outside races.
- **Big asks on the sprint board** (the user, 2026-12-05/06). Each has its detail in docs/SPRINT.md;
  these lines only point there so the backlog lists them:
  - A jail timeskip remains in SPRINT queue 12. Coldwater (#458) now has a five-move breakout puzzle (#586). `scripts/breakout.ts` checks saved attempts, the escape felony and pursuit.
  - Ranching, livestock auction and packing plant sales completed in #589 (SPRINT queue 13).
  - Nicky Claus: in December he and his reindeer fly over the city dropping gifts, chased (SPRINT
    queue 20; docs/SANTA.md).
  - El Gordo de Navidad, a December mission escorting Nicky Claus (SPRINT queue 25; docs/SANTA.md).
    The user will take it up later.
  - Kids in the city and the Bayhaven Children's Home; kids can never be hurt (SPRINT queue 24).
    Done (#460).
  - Snow plows and street sweepers from a utilities depot, shown on the maps (SPRINT queue 5). Done
    (#461, #477); leftovers in SPRINT queue 54.
  - New games start in the real-world month, on the 1st (SPRINT queue 46). Done (#463, #480). Saved dates persist (#520).
  - Rural traffic (#591, SPRINT queue 40). Tractor and Swiftbox road traffic, sheriff patrols and
    the robot delivery boundary are in place. The larger farm fleet remains a follow-up.
  - The save is over the perf guard's size limit: find what grew and shrink it (SPRINT queue 43).
    Saves are about a third smaller since #547; re-measure.
  - Ambulances stuck in stopped traffic, the medics check's spot 0 (SPRINT queue 44).
  - Christmas songs only in the game's December, and Holiday FM hidden in other months (SPRINT queue
    45). Done (#466).
  - Map pins for the country sites, and the prison's own icon and legend row (SPRINT queue 47). Done
    (#482).
  - Ambulances and fire engines as moving icons on the big map and the minimap (SPRINT queue 48).
  - The Bayhaven Children's Home Choir out caroling in December with candles (SPRINT queue 49;
    docs/SANTA.md). Done (#472).
  - The Swift watch, a Swiftbox smartwatch that tracks you and talks (SPRINT queue 36).
  - Crouching (SPRINT queue 32). Done (#523-#529, TK): Ctrl crouch, shelter and peek behind cover.
  - Blunt melee overhaul (SPRINT queue 37). Slices done: swings #423, animations #426, block and
    dodge #434; NPC and police melee still to do.
  - Working bay doors on the industrial roller shutters (SPRINT queue 33).
  - Fireworks on New Year's Eve and the Fourth of July (SPRINT queue 22).
  - Seasonal corn shipped in #557 and harvest stubble in #581. The scarecrow remains (SPRINT queue 23).
  - Horse-drawn sleighs and sleigh horses on snow (SPRINT queue 19).
  - An ice rink (SPRINT queue 14). Done (#473); leftovers in SPRINT queue 52. Hockey matches are still planned.
- **Speed: save size, tick time and download size** (the user, 2026-12-06: "No postgres yet, add
  those to the road map, save size, tick time and download size"). Owner: Perf when work restarts.
  Measure first, then fix the biggest of each.
  - **Save size:** the December 6 baseline was about 4.3 MB against the perf guard's 4300 KiB limit (SPRINT queue
    43). Find what grew (the wide map, east country, kids, plows) and shrink it. Don't raise the
    limit. Smaller saves also mean a cheaper capture and encode on the tick (see "Save capture tick
    on an aged room" above).
  - **Tick time:** re-measure server tick cost per room on today's main (wide map, east country,
    kids, choir, plows, rinks, snowmobiles) at the usual observer spots, against Perf's budgets
    (docs/PERF-BASELINE.md, server-performance.md). Find what each new system costs and bring the
    worst back under budget.
  - **Download size.** Updates #634 and #639 split the initial bundle and added precompression.
    Measure the initial transfer and later menu downloads separately. Earlier baseline follows. vehicles.glb alone went from 2.6 to
    3.7 MB with the vehicle interiors (#467-#471). List the biggest assets (models, textures,
    audio, fonts, JS), then trim them: interior LOD or lazy-loading interiors until you're inside,
    compression (meshopt/Draco, KTX2), and splitting rarely used assets out of the first load.
  - Postgres came with player accounts (#536, 2026-12-08; docs/ACCOUNTS-DB.md): characters live in
    the database; world saves are written in parts and streamed through gzip a piece per tick (#537,
    #541, #547).
- **Better bus routes and better train routes** (the user, 2026-12-06: "add to backlog better bus
  routes and better train routes"). Open for the user to say what "better" means before anyone
  starts; play the current routes and bring them a short list first. Likely questions: do routes
  reach the east country (suburbs, trailer parks, farmland, the prison, the speedway)? Are stops
  where people need them? How long are the waits? Does the L (or a new line) serve the new land? Do
  the transit map and timetables read well? Code: server/game/systems/buses.ts and trains.ts,
  server/game/transit.ts, client render/railway.ts and hud/transitMap.ts.
- **Volumetric clouds** (the user, 2026-12-06: "add to roadmap. volumetric clouds"). Real 3D clouds
  with depth, lit by the sun and moon, instead of flat sky layers: they drift with the wind, thicken
  and lower with the weather (overcast, rain, snow, storms), cast moving shadows on the city, and
  glow at sunrise and sunset. The camera is top-down and close, so they matter most as overhead
  cover, shadows and the horizon in low or first-person views. Budget-aware: a raymarched layer at
  low resolution with temporal reuse, scaled by the quality setting, and keep it free of NaNs (a
  black flash through bloom has happened before). Owner: whoever the user picks.
- **Snow that shows its depth** (the user, 2026-12-06: "look at snow more do see if we can convey
  depth better"). Today's lying snow (shared/sim/snow.ts, roadSnow, the deep-snow look #433) reads
  too flat. Look at it first in day, night and first person, then make depth readable:
  - real height on the ground, curbs and objects half buried as it deepens;
  - drifts banked against walls, fences and parked cars;
  - plowed berms along the strip a plow clears (#461 and B's blade-width finish);
  - tracks and footprints cut down into it, and wheel ruts with walls;
  - snow caps on roofs, cars, signs and railings with visible thickness;
  - side lighting and shadow, so depth shows from the top-down camera.
  Keep it cheap: displacement or parallax on the ground near players, not geometry everywhere.
  Owner: whoever the user picks (Worker B knows the snow code).
- **Street races across the city** shipped in #665–666. See the [route and staging audit](STREET-666-AUDIT.md).
- **A fleeing animal tramples people** (Worker A, 2026-12-04): a fleeing panther's steer() avoids only
  cars and players, so it can trample its prey or passers-by.
- **Swifty mission banner covers the compass on phones** (QA, 2026-12-04, pre-existing): on a 375-wide
  phone, .hud-mission (18–82 px) draws over the compass, clock and cash.
- **Two rented homes in one zone read the same** (QA, 2026-12-04): the lease texts say "your rented
  home in Riverside" for both. Adding the street name would separate them. Rare.
- **Older What's new entries that name inputs** (the integrator, 2026-12-04): #322 ("Tap or click a
  number…") and an older one ("press Hitch"). Reword with the prompts clean-up.
- **Characters on a phone shows no figure and no details** (tester, 2026-12-04): you can't see a
  character's look or record before picking one. Possibly a compact card for the one with focus.
- **Traffic lights glow into the haze at night** (#494, #581). The poles still disappear at
  their ordinary tile limit. A single batch draws the lit points through dusk and night, with
  visibility set by weather, approach direction and the condition of the pole.
- **Chat box Escape error** (QA, 2026-12-04, pre-existing): closing the chat with Escape throws
  "NotFoundError: Failed to execute 'remove'" at hud/hud.ts:198 (from 205); close() runs twice, from
  keydown and blur. Check input.isConnected before remove().
- (done #456) **Rejoining hands out the starter kit again** → docs/PLAN-DONE.md.
- **Renting polish** (tester, 2026-12-04): you can't find your own home (homeDoor falls back to a road
  node 4–6 buildings share; a map marker or a real door per lot); the building inspector shows a
  rented unit as "No current residents"; Move out has no confirmation; a small lobby leaves almost no
  room to place things; the placement prompt starts lowercase; texts are stamped a day early at
  midnight (phone.ts:184); "Midtown / Midtown" with no photo; no For-rent filter; "Projects" vs
  "Ashgrove" for the same listing; at 800×600 the bag overflows when the box is open.
- **Prompts clean-up** (asked 2026-12-04). Go through every prompt and instruction a player reads:
  interaction prompts ("E Talk · Name", "Help · Unit 404"), HUD hints, phone and menu text, tutorial
  and mission texts, and changelog entries. For each one, decide whether it's needed at all (no
  hint clutter) and whether the wording makes sense to a new player. Never hard-code a key: when a
  prompt must name a control, it says "Press {action_button}" and the game fills in the right key
  or pad button for the player's current input (keyboard, mouse, gamepad, touch), from the controls
  table (client/game/controls.ts). The changelog needs the same token, filled in when it's shown.
  Unclear phrasing to fix includes "Look at one" (it means inspecting a person or place with a
  click) and "press E" across old changelog entries. Watch for controls that change with the view: inspecting
  with a click only works top-down, and the same click fires a weapon in first and third person, so
  a prompt must say which view it means. Output: a list of every prompt with keep,
  reword or remove, then one pass that applies it.
- **Lit windows read as white panels at night** (QA, 2026-12-04): every shed's lit clerestory
  and office panes, and lit doors, are flat, evenly bright rectangles (near-white, some bluish).
  Against dark brick they read as painted panels, not light behind glass. Suggested: dimmer, one
  warm fluorescent tint (about 0.75/0.72/0.6), a soft vertical gradient or slight noise per pane,
  and the same for lit doors. How many are lit is right.
- **Street trees** (note from QA, 2026-12-04): today no city tree stands within 4 m of a road. If
  sidewalk trees are added, use street species (no spruce in a tree pit).
- **Industrial yard dressing** (2026-12-04, the artist's proposal): the yards between warehouses
  are bare asphalt from above. Add pallet stacks, drum pallets, dumpsters, IBC totes, a propane
  cage and parked forklifts. These need a worker for placement and collision boxes (like the camp
  props) and the artist for models; drums, pallets and a skip already exist in the park set.
- **Talk to anyone, slice 2 additions** (from the slice 1 test): other players nearby see the
  reply bubble (the card stays private); in chase view up close, your own body hides the person.

- **Returned to the backlog by the wind-down** (2026-12-04). Started or planned,
  not finished: leftovers of Swifty robots, horse country, the town square, the airport, keno, Sellow,
  the zoo, Herring Quay, the compass and the street audit, failing checks and repo chores (details: docs/BACKLOG-LEFTOVERS.md).

- **Health conditions for every resident** (asked 2026-12-04, implemented in [#683](HEALTH-683-AUDIT.md)).
  The original design follows. Branch 21 keeps personal details in private Wellbeing replies.
  Inspection shows observable traits. Health affects walking and leisure, with no automatic
  criminal behavior or public diagnostic labels. The weights are fictional game tuning.
  - **Data (pack nouns):** a registry of conditions, each with a display name, a kind (mental,
    physical, addiction), a severity range, and a realistic base prevalence by age and sex. Starting
    set:
    - mental: mild and major depression, anxiety, panic disorder, PTSD, bipolar, schizophrenia,
      ADHD, OCD, dementia in the elderly;
    - addiction: alcohol, opioids, meth, gambling;
    - physical: a missing finger or toe, blind in one eye, deaf or hard of hearing, a bad knee or
      limp, a bad back, asthma, diabetes, a missing hand, scars.
    A resident can have none, one or a few.
  - **Homelessness:** the homeless have much higher odds of addiction and serious mental illness,
    as in real life. Losing a home and traumatic life events can add a condition. The rates are
    RULES numbers.
  - **Effects, small and only where you'd notice:** erratic behavior in an untreated psychotic
    episode (talking to no one, pacing, outbursts); addicts seeking a fix, nodding off and
    hustling; depression or anxiety changing talk lines and outings; a limp slowing the walk; a
    line or two of dialogue for being deaf or blind in one eye. Visible ones (eye patch, missing
    hand, limp) are listed for the artist.
  - **Shown:** on inspection and through the talk-to-anyone card and topics, in plain and
    respectful wording.
  - Drawn at census creation and on life events; saved with the census (SAVE_VERSION bump).
    No treatment, doctors or medication yet; note where they would hook in.

- **Talking with people (#327, #588).** Bayhaven now has greetings, questions, a private log,
  nearby replies and job contacts. See `scripts/conversations.ts`. Player click inspection remains
  alongside Interact. The proposed click-to-talk change, other deal types and voiced greetings
  are follow-ups. The original design follows for reference.
- **Walk up and talk to anyone** (asked 2026-12-04; replaces click-to-inspect,
  which only works top-down with a mouse). The user's design: walk up to a person and press the
  action button to see who they are and talk to them. Everyone can be talked to.
  - **Meeting.** Close to a person and facing them, the action button (E, the pad's interact,
    a tap on the person) opens the conversation: their name and title, how they feel about you,
    and their state (on shift, off work, out of work, homeless, wanted), shown as in-world
    speech bubbles and a small clean card, not a web panel. Other interactables (doors, counters,
    cars) keep priority when you're facing those.
  - **Talking.** Short exchanges built from their real census life: a greeting that follows
    their feelings, small talk about their job, family and what happened to them lately, and
    questions (what's around here, who lives here, any work going, rumors). The pack supplies
    the lines; the engine picks by context.
  - **The log.** Everyone you've talked to goes into a log you can read (on the phone, or the
    pause menu): who, where and when, what you learned, and how they feel about you now. Logged
    people are not contacts.
  - **Becoming a contact.** Some conversations add the person to your phone contacts, which you
    can then call or text: offering them a job at a business you own (they're hired from the
    census), selling them drugs (a regular customer, tied to the weed side hustle), and any
    similar deal. The pack lists the kinds of deal; the engine handles the offer and the contact.
  - **Multiplayer.** Your log and contacts are yours; other players can't be "talked to" this way.
  - **Retire** the click inspection panel for players (keep it as a dev tool).
  - Slices (Worker A, `feature/talk-to-anyone`; each one tested on its own):
    - S2. Talking: a few topics on the card (their work, family, what happened lately, what's
      around here, who lives here, any work going, rumors), answered from their census life through
      pack line templates; picked with keys, the pad or a tap.
    - S3. The log: everyone you've talked to is kept with your character (who, where, when, what
      you learned, how they feel now) and read on a phone screen. Logged people are not contacts.
    - S4. Deals that make contacts: the pack lists the kinds of deal and the engine makes the offer.
      First, a job at a business you own (hired from the census), after which you can call and
      text them. Selling drugs is wired as a deal kind for the grow feature (section R) to switch on.
    - S5. Retire the click-to-inspect panel and the reticle for players (kept behind the dev
      console); tapping or clicking a person talks to them.
    - Not covered yet: NPCs have no "wanted" flag for the card to show, and Bayhaven's player has
      no voiced hello (Redrock's does).
- **NEXT (top priority, asked 2026-12-04): horse country, a glue factory, dually trucks and horse
  trailers.** Bayhaven gets horses, reusing Redrock's horse vehicles, mounts, grazing and pens
  (server/game/systems/mounts.ts, graze.ts):
  - **Horse farms and ranches.** On the edge of town (and later the countryside), each one has:
    - a farmhouse, a big barn with stalls, a tack room and a hay loft;
    - a riding arena, round pens, and post-and-rail or white board fencing around paddocks;
    - horses grazing and moving about in them.
    Ranch hands work there. Horses can be bought and are owned for good: you ride one, and it comes
    to your whistle as Redrock's do. A ranch can be bought as a property, like the bars.
  - **The glue factory.** An old brick rendering works on the industrial edge with tall stacks,
    steam and loading bays. A fenced horse pasture is attached to it with horses grazing in it: the
    ones waiting their turn. You can sell a horse at the gate, a dark-humoured payout, and a stolen
    horse is worth more there than it should be.
  - **Dually trucks.** Heavy-duty crew-cab pickups with dual rear wheels: a new vehicle with a model
    through the Blender pipeline, in traffic around the ranches and for sale. It has a gooseneck or
    hitch for towing.
  - **Horse trailers.** A towed trailer (two-horse bumper-pull and a big gooseneck). This brings
    trailer towing into the engine: hitch to a truck, it follows and swings on turns, can jackknife
    in a crash, and is unhitched where you leave it. Walk a horse in and out at the back ramp; the
    horses ride inside, and trailers can be stolen with the horses in them.
  Nouns (ranches, the glue works, horse breeds, the dually, trailers, prices) in Bayhaven's pack;
  the verbs (towing, loading animals, selling stock) in the engine.
  Built so far: ranches with staff, ownership and a vet; the glue works and its pasture; tack and
  Cobb's Feed & Tack (changelogs 256, 277, 288); the dually (306); horse trailers that hitch, swing,
  jackknife backing up and carry your horses (311); the walk-in barn (317); riding bareback and
  leading on foot (403); stored horses and trailers called to you from anywhere (424).
  - **Ranching and staff professions (complete, #589).** The first round pen manages batches of
    cattle, sheep and chickens. Feed and muck out for each growth stage. Hire a hauler and collect
    the agreed price at the auction or packing plant. Primary staff posts restore the correct
    trade by lot and post on hire and reload. A second job leaves the primary trade intact.
  - **Walk-in barn and boarding (complete).**
    1. Walk in. A grounds building with an interior spec gets an Interior like a street building's,
       drawn by its own model rather than plain boxes: the barn's aisle open at both ends, the
       stalls closed along it, the tack room off the aisle with the tack counter, the ladder up to the
       loft (a floor above, by the lift's floor menu), ranch hands at work inside. The model's roof,
       and its loft over the ground floor, are cut away when you're inside. **Done #317:** Grounds.rooms
       (world/grounds.ts) → world/barnLayout.ts; the model in three parts (art/horse_barn.py: body,
       loft, roof) cut by render/groundsCutaway.ts; `npx tsx scripts/barn.ts`.
    2. **Horses in stalls (done #584).** Leave an owned horse in the aisle and board it on foot at
       the tack counter. The room saves the ranch and stall on the horse's registration. Each barn
       has ten stalls. From 8 PM to 6 AM the paddock herd uses spare stalls. These transfers happen
       at the shift boundaries without a walk animation. Test with `node scripts/test-all.mjs stables`.
- **Dancers' numbers.** Making it rain on a dancer and buying her lap dances gives a chance of
  getting her number, added to your phone contacts. Never certain: the more you've spent on her, the
  better the odds, capped at 70%, and not too easy to reach.
- **Stripper animations, another pass.** The floor, pole and lap-dance moves (client render/pedPoses.ts).
- **Chairs and couches.** Seats you can sit on (strip clubs get both). Tables, stages and other
  furniture get real depth, so a seated player's legs don't show through or above them.
- **Own the zoo** (asked 2026-12-04; after the parks and zoo design pass; in progress: the design
  and its four slices in [ZOO.md](ZOO.md), slice 1 done, slice 2 done: the pens run from the
  office and the world draws them as the book has them; slice 3 done: staff, wages,
  sickness, escapes and the till held up, the staff census residents on shifts; slice 4 done:
  stands along the promenade with census vendors, and visitors walking the zoo: residents on
  their day out, then out-of-towners). The zoo is a property you
  can buy, like the bars and the casino. Its owner runs it as a light zoo-management game, in the
  genre of the zoo tycoon games but our own design and look, with no copied names, art or rules:
  - **The office.** A screen in the zoo office (the bar games' box) shows the grounds as a plan:
    the enclosures, paths, stands and gates, visitors walking them, money coming in.
  - **Animals and enclosures.** Buy animals from the species the zoo pack has. Each wants its own
    habitat (ground, water, shelter, space, how many together) and food. A happy one is a draw; an
    unhappy one paces, gets sick and can escape into the city (ties in with the panther easter egg).
  - **Staff.** Keepers feed and clean, a vet keeps animals well, guards stop escapes and vandals.
    Wages come out of the zoo's takings (the businesses' payroll, section D).
  - **Visitors.** Census residents and tourists come by day. Ticket price, attractions, food stands,
    restrooms and benches decide how many come, how long they stay and what they spend. The takings
    go in the business safe, which can be robbed.
  - **Seen in the city.** What the owner builds is the real zoo you walk round: new enclosures,
    animals and stands appear in the world for every player.
  Nouns (species, habitats, stands, prices) in the pack; the verbs (happiness, visitors, escapes) in
  the engine, so another universe could own a wildlife park or a circus menagerie.
  - **Vet's offices** (asked 2026-12-04; done 2026-12-04). Three in Bayhaven (PROPERTIES
    `vet_office`, placed last so nothing else moves), a business you can buy. Inside (interiorPlans.ts
    `vet`): a waiting room, the front desk and a consulting room. A vet and a vet nurse (plan spots
    with a PlanJob profession, hired by the roster on the day shift) and a receptionist (a counter trade)
    are census residents, paid by the owner at the night pickup. The zoo's vet is a census vet too
    (the `vet` profession). Not yet: anything to do at the desk (bring an animal in, buy pet food).
- (done #237, #252, #259, #262) **Weapon components and a gunsmith screen** → docs/PLAN-DONE.md. Not done: parts on a gun slung
  on your back, as no slung-gun model exists yet.
- **Automating the Swiftbox warehouse** (asked 2026-12-04; how you get to run it still to decide: a
  job track at Swiftbox, or the warehouse as a property). A light factory-automation game, in the
  genre of the conveyor-and-machines builders (Satisfactory and the like) but our own design and
  look, played in the real Swiftbox depot warehouse:
  - **The floor.** Inbound trucks back up to the dock doors and unload pallets. You lay belts,
    splitters and merges on the warehouse floor's grid, and place machines: depalletizers, scanners,
    sorters by route, packing and labeling stations, and van-loading chutes at the outbound doors.
  - **The flow.** Parcels are real things moving along the belts, visible from the floor and the
    mezzanine. Bottlenecks back up; a jam stops the line until someone clears it. Power and upkeep
    cost money; faster belts and better machines are unlocked as the depot's throughput grows.
  - **Goals.** Each shift has a parcel target and a deadline (the morning vans leave on time or the
    routes run late). Hitting targets raises pay and unlocks kit; the depot's numbers feed the Swiftbox
    story (the delivery routes, Act 1).
  - **Seen in the city.** What you build is the warehouse every player walks into, and the parcels it
    sorts are the ones in the vans and trucks outside (the trucks Benny teaches you to rob, too).
  Nouns (machines, belts, parcel kinds, targets) in the pack; the verbs (belts, routing, jams,
  throughput) in the engine.
- **The countryside: rural land and farms** (asked 2026-12-04; before the farm game below; the land
  done #414 and #436: country houses, two trailer parks, farms with their farmhouses, barns and silos,
  the junkyard, fields of corn, wheat and sunflowers and country brush through the seasons #556-#557.
  Clover Bend, the sheriff and dirt tracks arrived in #591. The feed store, equipment
  dealer and grain elevator remain open). Past the
  suburbs, a rural district: farmland in fields with hedgerows and fences, farmhouses with yards,
  barns, machine sheds, silos and grain bins, a feed store and a farm-equipment dealer, a grain
  elevator by the rail line, country roads and dirt tracks between them, and a small village. Slower
  traffic (pickups, tractors on the road, a combine on a trailer), fewer people, a sheriff's car
  instead of city patrols. The world generator lays it out like the other zones; the nouns (crops,
  buildings, vehicles) in the pack.
- **A light farm sim** (asked 2026-12-04; after the countryside). Buy or rent a farm and work it, in
  the genre of the farming simulators but our own design and look:
  - **Machines.** Tractors in a few sizes, and attachments that hitch to them: plow, cultivator,
    seeder, sprayer, fertilizer spreader, mower, baler, trailer, and a combine with swappable headers.
    Each attachment does one job to the ground it passes over; a bigger tractor pulls a wider one.
    Bought at the dealer (or stolen: they're vehicles like any other, with keys and trunks), owned for
    good, kept in your shed.
  - **Fields.** Each field remembers its state cell by cell: plowed, sown with what, fertilized,
    growing, ready, harvested, and you see it on the ground. Crops grow over game days through the
    seasons; weeds and a missed spray cost yield.
  - **Selling.** The harvest goes in a trailer to the grain elevator or the feed store, at prices that
    move; bales and produce to buyers in town. Hired hands can drive a machine down a field for a wage.
  - **Later.** The grow operation (section R) hidden among the crops. Livestock care and sales
    are available at the ranches (#589).
  Nouns (crops, machines, attachments, prices) in the pack; the verbs (hitching, field cells, growth,
  selling) in the engine, so Redrock could farm with horses and a plow.
- **Game mode: Life** (asked 2026-12-04). A role-play server mode, in the genre of the life
  role-play servers on the big military and crime sandboxes, but our own design and rules. A whole
  server runs as Life; it's a slower, persistent city where players live a life in it:
  - **Player jobs and factions.** Players take the city's jobs instead of NPCs doing them: police
    (patrol, pull over, search, cuff, fine, arrest, the station's cells), paramedics (revive the
    downed, drive the ambulance), mechanics and tow trucks, taxi and delivery drivers, shop and bar
    owners, farmers, and the criminal side (gangs, the grow operation, robberies). Police and
    paramedics are roles the host grants (whitelisted), with ranks; NPC police only step in when no
    players are on duty.
  - **Downed, not dead.** Shot or crashed, you go down and bleed out over a few minutes unless a
    paramedic (or a friend with a medkit) gets to you; dead, you wake at the hospital without what you
    were carrying and without memory of how it happened (a role-play rule).
  - **Laws and paperwork.** Licenses (driving, gun, hunting, business), fines and tickets, a criminal
    record, bail, and a court where a player judge can sentence (ties in with Jail Time).
  - **A player economy.** Wages from jobs, shop prices players set, things players make or grow and
    sell to each other, rent, taxes and insurance. Owned things stay owned.
  - **Talking.** Proximity text (and voice, later) so you speak to who's near you; phone calls and
    texts between players; a police and EMS radio for their channel.
  - **Running it.** The host's tools: grant roles, warn, jail, kick and ban, see a log of who did what;
    the server's own rules shown on joining.
  Nouns (jobs, ranks, licenses, fines, laws) in the pack; the verbs (roles, downed state, arrests,
  courts, economy) in the engine, so a Redrock Life server has a marshal, a judge and a doctor.
- **Fishing boats and a fishing game** (asked 2026-12-04; after the district, Herring Quay, which is done). Angling with
  rods, baits and a real fight, fishing boats from a dinghy to a trawler and shrimp boats, commercial
  fishing, licenses and a warden; six slices planned (details: docs/FISHING.md).
- **Cruise ships and cargo ships** (asked 2026-12-04). Big ships that come into port on a schedule and
  sail out to sea: a cruise liner at a cruise terminal, container ships at the docks' cranes, a tanker
  offshore. Players can take jobs on them and go to sea for a while:
  - **Cargo ships.** Deckhand, crane and lashing work loading in port, the engine room and the bridge
    at sea; a voyage takes a set stretch of game time and pays on arrival, with storms, breakdowns,
    stowaways, smuggling in a container, and pirates or a boarding to deal with on the way.
  - **Cruise ships.** Crew jobs (bar, kitchen, security, the casino, entertainment, the bridge) or
    sailing as a passenger; the ship is a walkable place with its decks, cabins, restaurants, pool and
    casino, and other players aboard. Cons, thefts and a missing passenger as work for the criminal side.
  - **At sea.** While a ship is out it's its own small world (the open sea, the ship, ports of call as
    short stops), and the character comes back to the city when it docks. You can leave on the next
    sailing or go back to the city at the next port.
  Nouns (ships, routes, jobs, cargo, pay) in the pack; the verbs (schedules, voyages, shipboard work,
  events at sea) in the engine.
- **Telescopes you can buy** (asked 2026-12-04; after the real night sky). A telescope is an item
  you buy and own for good:
  - **Where to buy.** A camera and optics shop, plus pawn shops and stolen ones on the side. The
    range runs from a small refractor and binoculars to a big Dobsonian and a computerized one on a
    tripod. Invented maker names, as in FIRST LIGHT.
  - **Using one.** Set it up anywhere: your yard, a roof, a park, out in the countryside. Look
    through it in a first-person eyepiece view of the real sky: the Moon's craters and phase,
    Jupiter's moons, Saturn's rings, double stars, the brighter nebulae and galaxies. What you see
    depends on aperture, eyepiece magnification, light pollution and the weather. The computerized
    one finds a named target for you.
  - **Into the city.** Pointed down a street instead, it's a spyglass: zoom in on windows,
    rooftops and people far off. That's handy for a heist, and nosy neighbors call the police if
    they catch you at it.
  - **Owned.** It's kept in your place, or placed there like other furniture (grow slice 1's
    placing). It sells second-hand.
  Nouns (telescopes, eyepieces, targets, prices) in the pack; the verbs (the eyepiece view,
  magnification, seeing) in the engine, sharing the night sky's catalog.
- **Airport** (asked 2026-12-04). An airport with airplanes and airliners, the jobs that go
  with them, and a bar styled as a proper airport bar.
  - **The airport.** A district at the map's edge: runway(s) with lights and markings, taxiways,
    an apron with gates and jet bridges, a terminal you can walk through (check-in, security,
    departure lounge, gates), a control tower, hangars, a fuel farm, cargo sheds and a parking lot.
    The runway runs off the map so airliners can come and go.
  - **Airplanes.** Small planes players can buy, keep in a hangar and fly (take-off, landing,
    crashes), building on helicopter flight (alt in the snapshot) and section I.
  - **Airliners.** Scheduled arrivals and departures on a timetable: taxiing, take-off, landing,
    parked at gates with ground vehicles round them. Arrivals can bring out-of-town visitors.
  - **Jobs.** Census residents with PROFESSIONS on shifts: pilots, cabin crew, air traffic
    controllers, gate agents, security screeners, baggage handlers, ramp crew and marshallers,
    fuelers, aircraft mechanics, terminal shop and bar staff. Player jobs too: baggage and fuel
    runs on the apron, charter and cargo flights in a small plane.
  - **The airport bar.** Airside past security and styled as an airport bar: departure boards,
    a window onto the apron, wheeled carry-ons by the stools, steep prices and travelers killing
    time before their flight.
  Nouns (planes, airlines, routes, the timetable, terminal shops) in the pack; the verbs (flight,
  the schedule, ground handling) in the engine.
  - **Slices.** (1-3 done #280, #291, #305: see docs/PLAN-DONE.md.)
    4. *Airport people.* [#679](AIRPORT-679-AUDIT.md) staffs screening lanes, gate desks,
       the tower, hangars and active stands through the census. Dedicated baggage handlers,
       marshalers, fuelers, pilots and cabin crew remain follow-ups.
    5. *Small planes.* Buy one, keep it in a hangar, and fly it: take-off, landing and crashes.
    6. *Player work.* Paid baggage and fuel runs on the apron landed in [#678](RAMP-678-AUDIT.md). Charter and cargo flights remain open.
- **Street sex workers** (asked 2026-12-04, [Branch 23 audit](NIGHT-685-AUDIT.md)). Street sex workers in the classic
  crime-sandbox style, kept non-explicit.
  Branch 23 uses existing sidewalks. Dedicated motel strips and robbery-specific reactions remain follow-ups.
  - **Who.** Adult census residents on night shifts, working known corners and motel strips in the
    rough districts, dressed by profession. Some work for a pimp tied to the turf's gang.
  - **Picking one up.** Pull up in a car and they get in; park somewhere quiet and the scene stays
    off-screen (the camera stays outside, a short fade). You pay cash, get some health back and
    drop them off.
  - **Trouble.** Vice stings (an undercover officer, and a wanted star if you're caught), pimps
    who don't like you robbing or hurting their workers, and feelings like any other resident.
  Nouns (corners, look, prices) in the pack; the verbs (pick-up, the off-screen stop, stings) in
  the engine.
- **Town square and courthouse** (asked 2026-12-04). One or more town squares and a
  courthouse, with everything that goes with them. Slices 1–3 shipped in #292, #302, #304 and #314.
  [Ordinary fines and clerk payments](FINES-675-AUDIT.md) shipped in #675. [Hearings and bench warrants](COURT-676-AUDIT.md) follow in #676.
  [Good behavior and parole](PAROLE-677-AUDIT.md) complete the court card in #677.
  Overdue fine enforcement remains in [the court plan](TOWN-SQUARE.md).
- **City builder mode** (asked 2026-12-04; DESIGN WITH THE USER, NOT ASSIGNED). A SimCity-style
  game mode on a shared region map of player cities, plus cities in the cloud joined by a shared highway.
  Don't start it until it has a full design and the user says go (details: docs/CITY-BUILDER.md).
- **Night sky follow-ups after the real star map** (the user approved the star map v1, 2026-12-05:
  real HYG stars with a credit, turning with the game clock). Later, each its own item: the Moon
  (lighting the scene and its phases), the Milky Way (Redrock's dark sky only; invisible from a lit
  city), and the bright planets.
- **Out-of-town commuters (asked 2026-12-04).** The user: "another way to get more population is
  commuters from different towns cities that aren't on our map". To build after the failing-check
  fixes, and after census homes scale with floor area (both touch census.ts).
  - [#680](OUTSIDE-680-AUDIT.md) adds a separate roster for two towns, local hiring priority,
    firm wages, station walks, NPC inspection and hometown conversations.
  - [#681](REGIONAL-681-AUDIT.md) adds shift-based arrivals by car, train and feeder bus,
    return trips and permanent local housing purchases. Bayhaven uses existing roads and
    transit stops as entry points. Separate town maps and interstates remain future work.
  - Original design goals follow. Vehicle choice by income and complete outside families
    remain possible extensions.
  - An outside census: a few named towns per universe beyond the map edge, each with households
    and residents, the same records as the city census but with no lot.
  - They fill the jobs the city's own residents leave open in firms, shops and services: hired,
    paid and given PROFESSIONS (dress and shift) exactly as locals are.
  - They arrive on the edge roads and highways at the start of their shift, driving their own car
    (by means), or by train or bus where a line reaches the edge. They park in lots and garages,
    work the shift and drive back out. Off screen, the clock places them (transit.ts), as it does
    locals. Morning and evening rush hours on the roads into the city follow from this.
  - Inspecting one shows "Name · Title · from <Town>".
  - They can buy an empty city home on the housing market and move in, becoming locals.
  - The towns are pack nouns (names, distance, the mix of means per universe); the engine never
    names them.
- **Heavy tow maneuvering since the handbrake change** (the user, 2026-12-06; backlog, unassigned;
  several hours). The wheel-lift rig hasn't driven right since the handbrake retune (e365f17), so
  scripts/heavy-tow.ts stays parked (`skip` in scripts/tests/manifest.mjs) until this is fixed. The
  check's test-setup fixes are on staging (fixes/towing-checks). Two bugs:
  - "Inside of turn": the front of the towed bus swings into a car queued on the cross street. The
    movement block holds the rig there, and it sits at full throttle for good, because its stuck
    recovery never notices that it isn't moving.
  - A loaded rig pulling around a parked car just before a stop sign swings the towed box truck
    across the street and stays jammed.
  - Fix: retune the wheel-lift path and the stuck recovery (server/game/ai/driving.ts,
    ai/wheelLift.ts), then remove heavy-tow's `skip`.
- **Tow trucks stuck at a held junction** (the user, 2026-12-06; backlog, unassigned; several
  hours). scripts/tow-yards.ts stays parked (`skip` in scripts/tests/manifest.mjs) until this is
  fixed. A returning wrecker reaches a junction with an occupied bus standing in the middle of it.
  Every exit fails `exitClear`, so `divertFlatbed` has nowhere to send it, and the wrecker waits
  forever.
  - Fix: let it turn around, and re-plan its route around a held junction (the route planner only
    counts drivers in a head-on standoff today). New turn-around logic in
    server/game/ai/driving.ts; then remove tow-yards' `skip`.
- **Vehicle art left from Artist 3's order** (the user moved these to the backlog, 2026-12-06;
  unassigned art). They fit the lane of Artist 3, who did vehicle interiors and window tint (#479).
  - The dirt bike's gauges don't turn with its handlebars.
  - The trawler and the lobster boat have no helm (art/workboat.py).
  - The tow truck, the heavy wrecker and the yard tractor are still box models: they need Blender
    models.
- **3v3 hockey** (planned). Two teams of three play ice hockey at a Bayhaven rink.
- **Owned vehicle insurance & phone cars app** (Ken, 2026-12-08; backlog, [Bug], Priority: High, Lane: Systems). Reported by DH: when an owned car is destroyed and insurance is paid, it disappears from the phone's cars app for a long time instead of showing up immediately (or grayed out with a cooldown timer, "impounded", or "pay insurance premium" status). Additionally, when insurance delivers the car, it spawns brand new without keeping player-purchased upgrades or color (sends a different color every time).
- **Body looting for equipment (backpacks, rigs, body armor)** (Ken, 2026-12-08; backlog, [Idea], Priority: Med, Lane: Gameplay). Add a way to loot bodies to take equipped gear such as backpacks, rigs, body armor, etc., similar to Arma 3, Tarkov, and other looter shooters.
- **Storefront assets TLC & rework** (Ken, 2026-12-08; backlog, [Idea], Priority: Med, Lane: Art). Redo and give TLC to all storefront assets across the city (gun shop, pawn shops, 24-hour stores, etc.).
- **City graffiti TLC & gang-oriented rework** (Ken, 2026-12-08; backlog, [Idea], Priority: Med, Lane: Art). Redo and give TLC to all graffiti assets in the city, making them gang-oriented to reflect Bayhaven's gang territories.
- **Mount corner street signs on top of stop signs** (Ken, 2026-12-08; backlog, [Idea], Priority: Low, Lane: Art). Move corner street-name signs onto the top of stop sign poles (like in real life) to save sidewalk space and reduce pole clutter.
- **Dog park sections in parks** (Ken, 2026-12-09; backlog, [Idea], Priority: Low, Lane: Art). Add fenced dog park sections to Bayhaven parks with dog play centers, agility tunnels, etc.
- **Street prop knockdown & debris bursts (trash cans, newsboxes, mailboxes)** (Ken, 2026-12-09; backlog, [Idea], Priority: Med, Lane: Systems). When hit, trash cans, newspaper kiosks, and USPS mailboxes should get knocked over, sent flying, and burst into matching debris (trash, newspapers, or mail).
- **Shootable seagulls that pop into raining feathers** (Ken, 2026-12-09; backlog, [Idea], Priority: Low, Lane: Gameplay). Allow shooting seagulls so they pop/explode into a shower of raining feathers.


## P. The AAA pass (asked 2026-12-02; every recommendation approved, to be planned and carried through to the end)

Keeping the GTA2 top-down play exactly as it is; this is readability, finish and feedback. In order,
each pushed as it lands (with a changelog entry). 1-3 done (#49, #51, #52): see docs/PLAN-DONE.md.

4. **Shops as counters.** The mechanic's showroom pattern everywhere: the gun on a rack turning,
   stat bars against what you carry; buying sounds and the cash counts down.
5. **Feedback.** Hit-stop, camera kick on shots, slow motion on big blasts, cash pickups showing
   their amount, a "what next" objective line under the radar.
6. **Streets.** Road decals (patches, cracks, manholes, oil, arrows, worn crossings, gutters), tree
   pits, newspaper boxes, litter; more people near shops and stops.
7. **Lighting.** A grade per time of day, contact shadow where buildings meet the ground, wet roads
   in the rain.
8. **Interiors kit.** Floor materials per venue, walls with thickness and caps in the cutaway,
   light pools under fixtures, a signature piece per venue, props along the walls.
9. **Map.** Legend filters, icons grouped when zoomed out, your route drawn.

## Q. Story, missions and cutscenes (asked 2026-12-02; draft, not started)

Goal: lore, real characters and cutscenes, and the mission engine built out the way the outlaw-era
universe does it (missions that go to different maps), all playable in multiplayer and in single
player. Top-down and GTA2 feel stay; borrow from
the later GTAs. Story and cast: docs/STORY.md (Swiftbox above Price; draft). What GTA has that we
don't: docs/GTA-GAPS.md. Takes over H2-H4 (scripted steps, teeth, story chains).

Bayhaven #590 completes the Act 1 roadmap card. The six missions have portraits, shared scene
timing, checkpoint recovery, crew leadership transfer and replay through the phone. See
[the mission guide](MISSIONS.md) for retry boundaries. The wider goals below include future
story work such as travel, voice production and new chapters.

- Q1. **The lore** (docs/STORY.md), built one act at a time with the user: the user's Swiftbox,
  Swifty, Rex Swift and Linda; Act 1 (you start as a Swiftbox driver with Benny); new cast members
  as content/characters/ files with voices; the act.scene mission list.
- Q2. **Mission scripts.** A mission is a pack noun: content/missions/<id>.json (giver, act.scene,
  needs, pay, steps). The engine holds the verbs, a registry under server/game/missions/script/
  (one file per verb): go, enter, collect, deliver, kill, steal, destroy, tail (keep close, unseen),
  chase, escort, defend, survive, wait, lose_heat, say (a call or a bubble in the world), scene
  (Q4), travel (Q6), checkpoint. Steps can spawn people and cars by role, set timers, and branch on
  what happened (`on: { escaped: 'chase', dead: 'next' }`). The six job kinds become scripts too,
  so payphone and phone work keep running through one engine.
  Failing, three tiers: a scripted loss that still moves the story on ("caught either way"); a fail
  that retries from the last checkpoint (offered on the death or bust screen, GTA V style); a hard
  fail that ends it (respect lost, retry from the marker). Twists (H3) are steps too: ambush, the
  mark bolts in a car, a tip-off with stars, a timed bomb, a double-cross.
- Q3. **Contacts and markers.** Story missions start at a marker with the giver's face on the
  radar and map (never forced, never on a timer); act gating by story progress saved on the
  character (`story`: done scenes, choices); replaying a done mission from the phone.
- Q4. **Cutscenes.** Scene steps the client plays: camera (frame a point or a person, pan, push in,
  follow), letterbox bars, actors (spawn, walk or drive to a mark, face, pose, leave), voiced
  bubbles (hud/talk.ts), fades; panels (two to four comic frames from the game camera with
  captions); the Courier's front page; radio news lines. Skippable: alone, hold a key; in a party,
  when everyone has. The world doesn't pause: actors are real entities, players in a scene can't
  be hurt or seen by AI, and anyone outside the party just sees it happen.
- Q5. **Party missions** (multiplayer; solo is a party of one). Whoever starts it hosts; players
  nearby or rung on the phone can join until the first checkpoint. The party shares objectives,
  markers, scenes and checkpoints; everyone is paid in full (GTA Online). Story credit goes to
  members who are at that scene or past it (to decide). The host leaving hands it to the next
  member; the last leaving fails it.
- Q6. **Mission maps.** A World takes its map (generateCity(seed, map) instead of the universe's one
  WORLD.map; the client's buildCityScene the same). A room keeps its main World and opens an
  instance World per party run on a mission map (authored, world/authored.ts, as Dallas is): small,
  no census, its own AI, statics and snapshots. `travel` moves the party over: a scene of the drive
  out covers the client building the new map; finishing or failing brings them back to where they
  left (with their car). A universe lists its mission maps (Bayhaven's under universes/bayhaven/maps/).
  Not on off-map strips like floors: roads, AI, radar and the map all read one City per World, so a
  second city on a strip would need every system taught about it.
- Q7. **Act 1 playable** (1.1-1.6), solo and in a party of two, with scenes, panels and the Courier.
- Q8. **The first mission map** and the mission that goes there (the user picks: the Air Hub for
  2.3 is the draft).
- Q9. Acts 2 and 3, then mission maps for 3.3 and 3.4.
- From Act 1 (decided with the user 2026-12-02; docs/STORY.md):
  - (in progress, 2026-12-04) **Swifty robots** (the user's definition; canon in docs/STORY.md, The
    brand). Built in slices (1-4 done #286, #293, #301, #303: see docs/PLAN-DONE.md):
    5. Orders. Things players order (phone apps, shops) arrive at their door by Swifty. Sounds
       (only identifiable ones, mixed quiet): motor whirr, lid latch, wheel bumps. Text bubbles carry
       the voice. Orders done 2026-12-04: `rovers.shop` (Bayhaven's Swiftbox app: the menu, the fee,
       the texts), client hud/phoneOrders.ts (the phone app), systems/roverOrders.ts (pay, a robot
       sets out from out of sight, follows you to where you stand on foot, hands it over bought;
       robbed, wrecked or gone and you're refunded; one order at a time), scripts/rover-orders.ts.
       Changelog #313; then #336, #340, #349, #360. Update #671 adds [doorstep orders](SWIFTBOX-671-AUDIT.md)
       for owned and rented homes. Update #672 adds [counter checkout](SWIFTBOX-672-AUDIT.md)
       for items sold both by the shop and by Swiftbox. Takeaway purchases remain available.
       Update #673 opens [compact Gas & Go kiosks](KIOSK-673-AUDIT.md) for both kinds of checkout.
       Update #674 adds [vehicle fuel, automatic refills and pump recovery](FUEL-674-AUDIT.md).
       Sounds still to do: waiting on the user's OK to fetch three CC0 recordings.
    Nouns (personalities, lines, cargo, the look) in Bayhaven's pack; verbs (sidewalk driving,
    delivery jobs, self-awareness spreading, the kill count's attitude, the respawn) in the engine.
  - **New gangs** (docs/STORY.md, The city, implemented in [#684](TURF-684-AUDIT.md)). Los Reyes, the Sixty Block Kings, the Vescari family
    and the Bayhaven Heritage Society (neo-Nazis, rebranded from the KKK; everyone's enemy) replace
    Varrio 22, Local 9 and Argo 7.
  - **Character builds**: every cast member gets a well-made model and a profile image (phone
    contacts, call bubbles, the marker's face). Benny wears a bucket hat.
- **1.3 as specced** (asked 2026-12-03; 1.3 shipped without these, docs/ACT1-MISSIONS.md "As built"):
  - **Garages.** Some suburban houses get an attached garage (`lotgen.ts` house): a door to the
    drive, a side door, walk in, cars park inside. Linda's holds the parcels and Kevin; 1.3's
    pickup moves in there.
  - **Fences and back gates.** Fences between back yards and along the back of a row, with gates;
    a hop over a low fence (jump clears it, a tall one doesn't). Sneaking to Linda's garage goes
    around the back, over a fence, as the spec has it.
  - **Back doors.** A house's back wall gets a door into its kitchen (interiors.ts shell), so a
    house can be entered front or back.
  - **Cul-de-sacs.** A suburb street that ends in a turning circle (city generation), houses round
    its end; Maple Court is one, and `street` picks it.
  - **A mission line on the air.** The server puts a clip on a talk station for players tuned to it
    (a new S2C message to client audio/radio.ts; the station's schedule resumes after it): Linda Live
    cutting to a rerun, and Linda's "Kevin was very upset" segment, voiced, instead of bubbles.
  - **A rating.** A Swiftbox Customer Experience score kept with the character, shown in the app,
    that a mission's `watch` (and late drops, rude customers) can lower; 1.6 can read it.

To decide with the user before Q2:
- Swiftbox's part: the money behind Price (the draft), or Swiftbox in place of Price.
- Story progress: decided 2026-12-03, per character; crewmates join by phone (docs/ACT1.md,
  Multiplayer).
- The first mission map: the Air Hub (draft), Larkspur Point, the Constance, or County Road 9.
Checks: `npx tsx scripts/mission-scripts.ts` (every verb headless), `scripts/party.ts` (two players
through a scene, a checkpoint and a travel and back).

## R. Grow operation (#220, #593)

The original roadmap loop runs in Bayhaven. The phone sends selections to the room, which owns
the batches, work shifts, orders and payouts. Equipment and products use the inventory system.
See [GROW.md](GROW.md) for the playtest defaults, remaining design ideas and implementation scope.

## S. Swifty 404: struck by lightning (#592)

The shared encounter runs in `systems/salvage.ts` outside the character campaign. Its cast and dialogue
live in `bayhaven/salvage.ts`. A carrier leaving releases the pickup. A room reload before delivery
resets the job to the fault location. After delivery the city keeps the outcome and parts count.
The six personalities share a patched chassis with individual trim. Lyle has a pixel portrait and
synthetic voice clips. The later storyline below remains separate.

The user's lore and this update: [SWIFTY.md](SWIFTY.md) (canon). It replaces the Unit 404 draft in
docs/STORY.md. Nouns (the robots, their lines and looks, Lyle, the yard's name, the mission) go in
Bayhaven's pack; verbs (bolts that strike, a robot that wakes, roams and remembers, a delivery tally)
in the engine. Spoilers stay out of the in-game Roadmap (src/client/roadmap.ts): it shows only the
lightning and "Something at the salvage yard".

**A server unlock, not a player one** (the user, 2026-12-07): anyone on the map can unlock Swifty, and
it persists for that map (saved with the world, server/persist.ts) no matter who is on it. So S3's
mission, Swifty being awake (S4-S5), the delivery tally (S6) and the songs (S7) are world state, not
character story progress. Once unlocked, a player who joins later finds Swifty already awake.

- S1. **Lightning bolts.** Storms already flash the sky and play thunder (render/weather.ts,
  audio/weatherSound.ts); add visible forked bolts that strike real spots (rooftops, poles, trees,
  something in the street), with the thunder's delay set by distance. A strike can hit a robot: the
  hook S3 needs.
- S2. **The robots.** Models and behavior for three kinds (each its own design, Blender pipeline):
  - **Swifty 404**: boxy and chunky, visible screws, a bent antenna, dented paint, treads, and a screen
    face (pixel smile, smirk, squint, sunglasses).
  - **Shifty Pro**: upright and squat, a domed head, three stubby legs, glossy white, one blinking
    light, no face. Clumsy (bumps walls, tips on curbs, drops packages), reads a script that ends in
    an upsell, and one that spots you can call in a chase. Replaces old Swifties on their routes.
  - **Chippies**: scrap-built from old Swifty parts, each with its own personality and style (the
    six in SWIFTY.md first), looking like any beat-up old Swifty from outside.
  - To settle first: the street Swifties' look (today a six-wheeled cooler box; a Chippie must pass
    for one).
- S3. **The mission: dispose of a defective Swifty.** Lightning strikes Swifty on its route; Swiftbox
  stamps it 404 and sends the player to dump it at the junkyard. As far as the player knows, it's
  toast. A mission pack noun (content/missions/, docs/MISSIONS.md).
- S4. **It wakes up in the junkyard** and befriends the owner, Lyle Dorsey (a cast member: model,
  voice, profile image). Rename Rusty's Salvage Yard (universes/bayhaven/country.ts) to Dorsey
  Salvage.
- S5. **Swifty out in the city.** After S4 it roams the map and is sometimes at the junkyard, with
  organic interactions: talking, following, its lines and moods, picking up slang from the radio.
  Destroyed, it turns up again elsewhere.
- S6. **Deliveries to the junkyard, a secret.** Players can deliver things to the yard. The more
  that's delivered, the bigger Swifty's arming becomes, unbeknownst to the player: nothing in the
  game says so for a while (no meter, no text). Kept with the world.
- S7. **Swifty's music waits for it to wake** (the user, 2026-12-07). "Little Computer" and "Any Day
  Now" (artist Swifty, on 100.3 The Mullet: content/radio/mullet/tracks.json) don't play anywhere
  until Swifty has become self-aware (S4) in that world; then everyone on the map hears them. A pack flag on the tracks (held until a story beat) and an
  engine check in the station's rotation, so the engine never names the songs.
- Later (lore, not this update): the Chippie army in plain sight and its tells, the blink-twice
  signal, "Little Computer" and "Any Day Now" on the radio more often near the end, Halyard and the
  land, and the Swifty Mech final boss.
