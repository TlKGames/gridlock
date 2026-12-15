# Playtest playbook

How to play GRIDLOCK and check it quickly. For anyone testing a change. Ports and branch rules are in
`docs/TEAM.md`; what's built is in `docs/STATUS.md`; known gaps are in `docs/PLAN.md` (the backlog) and
`docs/BACKLOG-LEFTOVERS.md`; the queue and open branches are in `docs/SPRINT.md`. Locally, run tsc,
the build and only the checks your change touches (`npm run test:changed`, or `scripts/test-all.mjs
--changed` / `--jobs N`); GitHub's matrix CI is the gate for `main`.

## What the game is

A top-down multiplayer crime sandbox in the browser, up to six players per game, with a
server-authoritative Node simulation and a three.js client. The main universe is Bayhaven, an
original island city with gangs, police, jobs, a story (`content/story/act1/`), shops, property,
firms, homes, bar games, a zoo, ranches, a harbor and an airport. `redrock` (a western) and `dallas`
(a 1930 proof of concept with empty streets) run on the same engine.

- **Modes** (picked when a game is created): Free roam (`free`), Frag race (`frags`), Tag (`tag`),
  Money race (`money`). Defined in `src/universes/bayhaven/missions.ts`.
- **Hardcore rules**: One Life (a death ends the character) and Jail Time (a bust is a sentence in
  game days). Chosen per character, or forced on everyone by the host (`src/shared/hardcore.ts`).
- **Host settings**: friendly fire, which views are allowed, hardcore rules, players on the compass
  (`src/shared/roomSettings.ts`).
- **Rooms**: a four-letter code. The server saves room state in PostgreSQL. Use the same code
  and database when checking persistence after restart.
- **Views**: third-person chase (the default), top-down and first person. `\` (pad R3) cycles them,
  and the last one used is remembered on that browser.
- **Clock**: a game day lasts 24 real minutes.

## Start and join

The shared dev game is on http://localhost:5229 (API 5228), served from the shared checkout.

| URL | Does |
|---|---|
| `/?mute&play=Name` | Unsaved guest in a new private game; the URL becomes `#CODE` |
| `/?mute&play=Name#CODE` | Unsaved guest into that game |
| `/?mute` | The real front end: make a character, then Games or Multiplayer |
| `&u=redrock` | Another universe |

**Always use `?mute`.** The Browser pane plays through the user's speakers.

A second player is a second tab with another name and the same `#CODE`. Guests are not saved, so use
a real character (from the front end) for anything about progress, rejoining or hardcore rules.

### Controls you need

W A S D move or drive, Space jump or handbrake, E / F action (get in, doors, shops), M map, I
inventory, P phone, T chat, Tab scores, Esc pause (tabs include Settings, Controls, Online), `\`
view, `` ` `` console. Full tables: `docs/CONTROLS.md`.

## Get around fast

### Console cheats

Press `` ` `` (`src/server/game/systems/console.ts`). `help`, `players`, `help cheat`; Tab completes.
Add a player's name at the end to cheat on them: `cheat money 5000 Name`. Everyone else is told.

| Command | Does |
|---|---|
| `cheat money [n]` | Cash (10,000 by default) |
| `cheat gun <name> [ammo]`, `cheat guns`, `cheat ammo` | Weapons (only what your gear has room for) |
| `cheat item <id> [n]` | Items, counted as bought (ids in `src/universes/bayhaven/items.ts`) |
| `cheat heal`, `cheat god` | Full health and armor; no damage |
| `cheat wanted <0..5 \| +1 \| -1>` | Wanted level |
| `cheat car <id or name>`, `cheat fix` | A vehicle beside you; repair the one you're in |
| `cheat time <hh \| hh:mm \| hhmm>` | Server time (shifts, opening hours, light) |
| `cheat month <1-12 \| name>` | The month (the day and time stay): season, daylight, the weather's odds |
| `cheat weather <clear\|cloudy\|rain\|storm\|fog\|snow\|blizzard>` | Weather (in a freezing month rain falls as snow and a storm is a blizzard) |
| `cheat tp [place \| district \| x y]` | Teleport; with nothing after it, to your map waypoint |
| `cheat stalk` | Sends the loose panther after someone |

The same commands work as numbers dialed on the phone's keypad (`src/universes/bayhaven/cheats.ts`).
Code: `src/server/game/systems/cheats.ts`.

### Dev chat commands

Only on a server started with `GRIDLOCK_DEV=1` (`npm run dev` sets it). Type in chat
(`src/server/room.ts`, `case 'chat'`):

- `/tp x y` (no water or wall check), `/cash n` (sets cash)
- `/job <id>` starts a job (ids in `src/universes/bayhaven/missions.ts`)
- `/story <id> [step]` starts a story mission, for example `/story 1.3`
- `/skill pool 500` or `/skill darts 500`, `/wreck` (destroys the nearest vehicle)
- `/traffic [id]` (why an AI car is stopped), `/tow` (tow truck status; works without the flag)

### Browser hooks

| Hook | Use |
|---|---|
| `window.__game` | The client `Game` (`src/client/game/game.ts`), set once you're in |
| `window.__front` | Menu and backdrop on the front end (not set with `?play`) |
| `window.__forceTime = minutes` | Lighting only; the server's clock doesn't move |
| `window.__camAt = {x, y}`, `window.__camHeight = m` | Pin the top-down camera for a close look |

Useful from JavaScript (TypeScript privacy doesn't apply at run time):

```js
const g = window.__game;
g.you;                 // cash, bank, hp, ar (armor), wl (wanted), w (weapons), vid (vehicle), mode
g.ownState(1);         // x, y, angle, vid, driving
g.code;                // room code
g.conn.send({ t: 'console', line: 'cheat money 5000' });
g.conn.send({ t: 'chat', text: '/tp 1000 1000' });
g.ui('action');        // also 'map', 'phone', 'inventory', 'menu', 'view'
g.map.city.services.concat(g.map.city.properties).map(p => [p.name, p.x | 0, p.y | 0]);
```

### Hidden pane: step the game yourself

A hidden Browser pane freezes or crawls `requestAnimationFrame`. Stub it and call the frame by hand.
The waits matter: the server runs on its own clock.

```js
window.requestAnimationFrame = () => 0;
window.step = async (n = 30) => {
  for (let i = 0; i < n; i++) {
    await new Promise(r => setTimeout(r, 33));
    window.__game.frame(performance.now());
  }
};
await step();
```

To walk or drive, hold a key across steps. Switch to the top view first (`g.ui('view')` until
`g.viewMode === 'top'`) so W is north and D is east.

```js
dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w' }));
await step(60);
dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW', key: 'w' }));
```

Screenshots work after stepping. Reload the page to get normal frames back.

## Find a place

- **Map**: M. Search the legend, click to set a waypoint, then `cheat tp`. Right-click clears it.
- **By name**: `cheat tp Prestige`, `cheat tp Halcyon Park`. It matches part of a name, ignoring
  spaces. Places are tried before districts, so `cheat tp Ashgrove` goes to a shop with Ashgrove in
  its name, not the district center.
- **List them**: the `g.map.city` line above. District names are at the bottom of
  `src/universes/bayhaven/zones.ts`.
- **Layout stats** for a seed: `npx tsx scripts/citystats.ts [seed]` (the game's seed is 1337).

## Test servers from a worktree

Run `npm run db` in the worktree with Docker running to configure its local PostgreSQL database.
Don't run `npm run dev` outside the shared checkout: it wants port 5229 and quits when it's taken.
Start the two halves on your role's ports (`docs/TEAM.md`): first port server, second client.

```powershell
$env:GRIDLOCK_PORT='5240'; $env:GRIDLOCK_DEV='1'; npx tsx src/server/main.ts
```

```powershell
$env:GRIDLOCK_PORT='5240'; node node_modules/vite/bin/vite.js --port 5241
```

Each worktree has its own local database. Different client ports also have separate browser storage. Close servers and tabs when you're done.

## Known traps

- **Sound.** Use `?mute` every time.
- **Hidden pane.** See stepping, above. With two tabs, step each one.
- **No vehicle models from a worktree.** A Vite server started from a worktree whose `node_modules`
  is a junction loads every Blender glb with no parts, and merging them crashes (probably three.js
  loaded twice). This was never confirmed fixed. Don't trust model or visual checks from such a
  server (or install `node_modules` in the worktree instead of linking it), and don't file the crash
  as a feature's bug.
- **The shared server restarts on merge.** `npm run dev` watches files, so a fast-forward of the
  shared checkout restarts the game and drops connections. Reload and rejoin.
- **One game per character.** Joining again with the same character takes over the old connection.
- **"Version mismatch: refresh the page."** An old tab against a newer server.
- **Listed as open in `docs/BACKLOG-LEFTOVERS.md`**, so check before filing again: teleporting into a vehicle
  gives a black screen; the waterfront point (1972, 1880) drops you in the sea;
  `cheat weather fog` shows nothing.

## Test scripts

Run one with `npx tsx scripts/<name>.ts`. These headless checks create their own rooms.
An in-memory check cannot verify persistence across a server restart. Another universe:
`npx tsx scripts/universe.ts redrock <name> [args]`. Types: `npx tsc --noEmit -p .`

### Which script covers what

| Area | Scripts |
|---|---|
| Rooms, saves, joining | `rooms`, `persistence`, `rejoin`, `characters`, `invites`, `server-settings`, `hardcore`, `jail` |
| Network, riding | `netcode`, `netstats`, `passenger-smooth` |
| Players together | `coop`, `mpwanted`, `loot-split`, `tag`, `crew-story`, `sellow-deals` |
| Combat, police | `accuracy`, `melee`, `damage`, `witnesses`, `response`, `dragout`, `military`, `indoors`, `npc-allies` |
| Money, ownership | `bank`, `business`, `firms`, `housing`, `sellow`, `sellow-rent`, `insurance`, `robbery`, `vault`, `cheats` |
| Items, phone, orders | `inventory`, `placing`, `cell`, `rover-orders`, `rovers`, `unit404`, `radio`, `jukebox` |
| Jobs and story | `missions`, `indoor-jobs`, `sit-down`, `stash`, `story`, `story-1.3` to `story-1.6`, `deliveries` |
| Driving, vehicles | `drive`, `pointdrive`, `vehicle-parts`, `burnout`, `monster`, `semi`, `turret`, `riders`, `props`, `bridge-rails`, `pavement`, `garage-parking`, `stolen-vehicles` |
| Boats, helicopters, trains, airport | `boats`, `heli`, `trains`, `airliners`, `airport-site`, `airport-terminal` |
| Buildings | `interiors`, `plain-interiors`, `doors`, `floors`, `storeys`, `storeys-walk`, `building-inspection` |
| Places | `courthouse`, `square`, `market`, `harbour`, `beaches`, `glue-works`, `swiftbox`, `swiftbox-trucks`, `vet-office`, `arcade-attendant`, `gta2check` (jump, ammo, paint and chop shops) |
| Games | `cards`, `craps`, `tables`, `bar-games`, `pool-rules`, `shuffleboard`, `darts-modes` |
| Residents, NPCs | `census`, `family-life`, `family-names`, `npc-life`, `npc-services`, `service-shifts`, `shop-staff`, `npc-transit`, `npc-walking`, `npc-interactions`, `npc-rail`, `npc-bus`, `ped-crossings`, `bums`, `stalker`, `vendors`, `vehicle-streaming` |
| Zoo | `zoo`, `zoo-own`, `zoo-pens`, `zoo-staff`, `zoo-till`, `zoo-stands`, `zoo-visitors`, `zoo-escape` |
| Horses, ranches, the western | `ranch`, `barn`, `ranch-business`, `horse-tack`, `horse-trailers`, `redrock`, `terrain` |
| Sirens, signals, sound | `sirens`, `signals`, `ambience`, `vendor-songs` |

### Heavy: run one alone

Long simulations. Run in the background, one at a time, and only when the change calls for it:
`smoke [seconds]` (`npm run smoke`, six bots: tick time, NaN, message sizes), `performance` (`npm run perf`),
`traffic [seconds]`, `signals [seconds]`, `npc-driving`, `npc-commute`, `npc-tow`, `heavy-tow`,
`tow-yards`, `semi-recovery`. `npm test` runs every CI check; for a branch, `npm run test:changed`
runs only those its changes need, and `node scripts/test-all.mjs <name>` runs one.

### Already failing or flaky

Parked (the `skip` entries in `scripts/tests/manifest.mjs`; no run picks them): `service-shifts`,
`shop-staff`, `heavy-tow`, `tow-yards`. Known flaky on GitHub's CI (docs/SPRINT.md
"STATE" has the current list): the kids "out front of it" check, medics (an ambulance stuck in
traffic, SPRINT queue 44), the rinks kid draw, and revive kneel. Others in the old lists
(`npc-driving`, `npc-commute`, `placing`, `citystats`, `indoors`) have failed on busy runs before.
If one fails, run it again, then on `origin/staging`, before blaming the branch.

### Never, and not tests

- **Never** run `scripts/voice-calls.ts`: it starts a GPU voice render. Never loop over all scripts.
- Tools that write files or need local programs: `voices`, `scripts-md`, `model-specs`, `blender`,
  `hear`. Helpers: `tools`, `universe`, `stallTrace`, `dev.mjs`.
- `monitor` watches a running room and needs the server's `MONITOR_KEY` (`npm run monitor`).

## How to test a feature smart

1. **Read what changed** (the changelog entry, the commit or PR text): how to reach it and what was already checked.
2. **Happy path first**, muted, as a player would. Use cheats to get there, not to skip the part
   under test (money for a purchase is fine; teleporting past a walk-in door you're testing is not).
3. **Then try to break it**, picking only what applies:
   - Multiplayer: a second player watching, using it at the same time, or acting for someone who
     doesn't own it; friendly fire off; a passenger; the host changing settings.
   - Save and rejoin: reload the tab, leave and come back with a real character, and for room state,
     let the server restart and reopen the code.
   - Death: `cheat wanted 5` and stand in the open, mid-use. Arrest: `cheat wanted 1` and let an
     officer reach you. Bought things must survive both; found things may be lost.
   - Hardcore: use a throwaway character. One Life ends it for good, and nothing carries over.
   - Reset (a `SAVE_VERSION` bump in `src/server/persist.ts`; there are no save migrations, the world
     wipes): bought places are refunded and bought items go to the safe deposit box
     (`src/server/reset.ts`). Characters, cash, cars and bought gear carry over.
   - Edges: not enough cash, full bag, walking away mid-action, night and closing time, in a vehicle.
   - UI: each allowed view; a controller or phone-sized screen if the change touches input or HUD.
   - Engine changes: one quick check in `redrock`.
4. **Don't re-test what a script covers.** Run the one or two scripts for the area and spend the
   browser time on what a script can't see: feel, wording, looks, timing, two real players.
5. **Stop when you're confident.** The happy path and the likely failures hold: report it.
6. **Report**: PASS, or numbered bugs with steps, expected, actual and severity. Say what you didn't
   check.
