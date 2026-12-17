# GRIDLOCK

A top-down multiplayer sandbox for up to six friends in the browser. Bayhaven is the city of crime, crew jobs and everyday life, and it is the game. The engine also has a Redrock Territory frontier universe (and a Dallas 1930 proof of concept) from earlier work; they are kept compiling but are no longer developed.

The source code is on GitHub at https://github.com/DHarv44/gridlock, under the MIT License.

## Play

```
npm install
npm run db
npm run play
```

The game keeps accounts, characters and worlds in Postgres, so you need
[Docker Desktop](https://www.docker.com/products/docker-desktop/) running first (on Windows, run
`wsl --update` once if Docker asks for it). `npm run db` starts a local Postgres in Docker (the
`gridlock-pg` container on port 55432), makes this checkout's database and writes its address to
`.env`. Without a database, `npm run dev`, `npm run play` and `npm start` refuse to start and tell
you to run `npm run db`. Each checkout or worktree gets a database of its own in the one container.
`npm run db -- reset` empties this checkout's database and `npm run db -- stop` stops the container.
Never point your PC at the test or live servers' databases.

Open http://localhost:5228, create a game, then press **Esc → Invite friends**. Each link opens the right universe and fills in the room code. Your friend picks a character and clicks **Join**.

**Windowed keyboard play.** Leave the local server running. In a second terminal in this folder run `npm run window`. To join a hosted game directly use `npm run window -- "https://your-server.example/#CODE"`. The first launch downloads Electron and requires Node 22.12 or newer. The resizable window has its own local settings and player identity. Hold Ctrl with W to crouch or dive while moving. You can change **Settings → Accessibility → Toggle crouch**. Close with the window X. System shortcuts still apply. A regular browser tab can ask before leaving a game but may intercept Ctrl+W before the game sees it.

- **Same Wi-Fi or Ethernet.** Click **Copy same Wi-Fi invite**. If your PC has several network adapters, choose the one connected to your friends' network.
- **Internet from your PC for a play session.** Install Cloudflare's `cloudflared` once (on Windows, `winget install --id Cloudflare.cloudflared --exact`). Start the game with `npm run share` in place of `npm run play`. Click **Copy internet invite** and keep the host terminal open while you play. This publishes your game server through a temporary Cloudflare Tunnel. Each launch gets a new public address and your router can keep its existing settings. [Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)
- **Always-on hosting.** On Railway, connect the game service to a PostgreSQL service. Set
  `DATABASE_URL` on the game service to `${{Postgres.DATABASE_URL}}` if the database service is
  named Postgres. Keep testing, staging and production databases separate. [railway.json](railway.json)
  sets the production build, Node start command and health check at `/api/health`.
  Share `https://<your-app>.up.railway.app/#CODE` with players.
- **Existing public address.** Opening the game at its public URL makes **Copy internet invite** available there. To offer that same link from localhost or Wi-Fi, set `GRIDLOCK_PUBLIC_URL` to the externally reachable origin before starting the server. Include the external port if needed. For example, use `https://play.example.com` for a reverse proxy or `http://your-public-ip:5228` for an existing port forward.

PostgreSQL stores accounts, characters and room state, including property ownership, business
safes and the clock. See [Accounts and Postgres](docs/ACCOUNTS-DB.md) for local setup and recovery.

**Radio:** each vehicle's radio comes tuned to its own station; press Q or . (, for the previous
station; controller: D-pad down on the Default layout) to cycle that vehicle's radio through Off and the stations
(src/universes/bayhaven/radio.ts: music and talk stations from 89.3 Holiday FM to 107.7 WTF). Stations are broadcasts on the server's
clock: every player on a station hears the same song at the same moment, and switching cars
never restarts anything (you join whatever is on air). A station plays every audio file
(.m4a, .mp3, .wav; lengths are read from the files) in its folder, with commercial breaks
between songs (one random spot from the folder's `commercials/` subfolder after a song now and
after 1 to 3 songs, never the same spot twice in a row; a station with no commercials plays songs
back to back). Song titles and artists come from `content/radio/<station id>/tracks.json` (file
name → `{ title, artist }`); a song without an entry shows its file name. The station folder is
`content/radio/<station id>/` in the project. Folders are read live, so new songs just show up.
Songs may also sit one subfolder down (Holiday FM keeps its songs in `content/radio/holliday/Christmas/`).
A song can also play on a second station: an entry with `"from": "<station id>"` in that station's
tracks.json borrows the file from the other folder (Kai Delaney's "Ho" plays on both Holiday FM and
106.1 Neon FM that way).

**Characters:** up to 5 per browser, kept in that browser's local storage: name, look, cash,
cars, felony record, respect. You bring your character when you join; the server checks the
values and sends progress back every few seconds (and right after purchases) to be saved.
Server redeploys can't lose them; clearing the site's data in the browser does. Properties
belong to each room and stay on the server.

**Continue:** each room belongs to one universe. A character remembers its last room,
spot and the vehicle it was driving. "Continue in CODE" in the lobby goes back into that room
(reopened if nobody is in it). Whoever joins a room, by code or by its link, comes back at their
own character's last spot, in that vehicle.

Run `npm test` to typecheck and run every check (slow). While working, run `npm run test:changed`, which runs only the checks that cover files you changed. GitHub's matrix CI runs them all before anything reaches `main`.

### Checking performance

Open **Esc → Graphics → Performance monitor**. The HUD updates once a second. At 60 FPS a frame takes about 16.7 ms. The room targets 30 ticks/s with a 33.3 ms tick budget, and sends 15 snapshots/s. The worst frame and tick over the last minute help catch intermittent freezes. When the slowest room tick exceeds its budget, the monitor shows which phase took the most time during that tick. If the room holds 30 ticks/s while FPS falls, check the renderer and browser heap. If snapshots fall behind, compare the room tick rate, ping and time since the last snapshot.

The browser heap reading is an estimate where supported. The room heap measures JavaScript in the simulation worker. The renderer reports counts of geometries and textures. For a server check, run `npm run perf -- 5 quiet` with one observer or `npm run perf -- 5 busy` with three observers in different locations. Use `npm run perf -- 6 ride` to seat one of those observers on a feeder bus and exercise city streaming while it drives. The number sets the simulated minutes. Each run creates a fresh temporary room, builds and serializes real snapshots, runs autosaves and discards outgoing messages. The output includes per-minute tick percentiles, over-budget counts, active population, registered vehicles, save size and heap after garbage collection. The final table shows the average cost of each phase and how often it was the largest part of an over-budget tick. Timings include pauses that occur inside the phase.

## Things to do in Bayhaven

- **Gang payphones**: booths in each gang's turf blink in the gang's color when there's work.
  Walk into a ringing phone to answer it. Jobs: hits, torching rival cars, stealing specific rides, courier runs,
  turf-war rampages. Pay plus respect with the gang (and less with its rivals).
- **Respect**: three meters under your wanted stars. Kill a gang's members and it drops; sink low
  enough and that gang jumps you on sight and stops offering work.
- **Cell phone** (P, controller LB): Contacts, Messages and Bank. Do payphone work for a gang until
  it trusts you and it texts you its number; then its people call with work (paying a bit more), and
  you can ring them to ask. Your businesses and your bank text you too.
- **Banks and ATMs**: dying drops some of the cash you carry and getting busted costs a fine, but
  money in the bank is safe. Bank it at an ATM (on the walls of banks, corner stores, diners, clubs,
  car washes and gas station kiosks) or a bank's counter. Shops take your cash first, then the bank for the rest.
- **Walk-in places**: gun shops, corner stores, gas station kiosks, diners, nightclubs and warehouses
  open up when you walk to their door: the roof comes off and you walk in, past the shelves and booths
  to the counter, where the clerk is and where you do business. Banks and police precincts open up
  too.
- **The bank job**: blow the vault door with an explosion (grenade, rocket, car bomb) and the cash
  inside is yours, if you can get away: the alarm goes out to the whole city and you're on four stars.
  The vault shuts and restocks after a while.
- **Businesses**: income fills each one's safe (up to 8 game hours of it). Empty it at the door, or
  at midnight an armored car takes it to your bank (less 10%). Gangs that don't respect you send a
  crew to lean on your places: kill them, pay them off at the door, or lose the safe. Your car wash
  takes the heat off, your warehouse fences stolen cars above chop-shop prices, and your nightclub's
  back room puts you in touch with any gang that will work with you.
- **Kill-frenzy crates**: red-and-black crates in parks and lots. Grab one for a weapon and a timer.
- **Room modes** (picked when creating a game): Free roam, Frag race (first to 10 player kills),
  Money race (first to earn $50,000), Tag (one player is "it", marked for everyone; kill someone
  while you're it and they're it; least time it after 10 minutes wins). The winner is announced and
  a new round starts.

## Controls

Keyboard and mouse, or a controller. On foot W/A/S/D (or arrows) run north/west/south/east on
screen and you face the way you run (or aim with right mouse); shots go that way and auto-aim at
whoever is ahead of you (±16°). Left-click an NPC or vehicle to inspect it, or click empty ground to clear the selection. Hold the right mouse button and left-click to fire or swing. Esc → Change controls has a Keyboard / Mouse tab (two keys per action;
Delete clears a slot) and a Controller tab (rebind buttons). Every action is its own setting,
grouped On foot / Car / Helicopter / Tank / Weapons / General; one key can do different jobs in
different groups (Space jumps, handbrakes and climbs), and only clashes within a group are cleared.

**Controller** (any standard-mapped pad, no setup; browsers reveal a pad only after you press one
of its buttons on the game page, and only over https or localhost, so a plain-http LAN address
won't see it; the game says "Controller connected" when it does): the left stick moves in any direction and how far
you push sets the pace; the right stick aims (tank turret in a tank). In vehicles the left stick
steers in proportion, RT is the gas, LT the brake and reverse. RT also fires on foot. Defaults: RB fire, Y action,
A jump/handbrake/climb, B sprint/descend, D-pad left/right weapons, D-pad down scores, View map,
Menu pause. Menus: D-pad or stick to move, A to choose, B to go back.

The semi tows an articulated trailer: it swings wide on turns, can jackknife, and scrapes on walls.
Trailers have weight, and backing one up swings it the opposite way to the steering.

| Key | Action |
| --- | --- |
| W/A/S/D or arrows | On foot: run north / west / south / east (diagonals too) |
| W/S · A/D in vehicles | Gas / brake, reverse · steer |
| Left click | Fire / swing (top-down: hold Aim to fire) |
| Left Ctrl or Right Ctrl | Crouch (hold; toggle available in Accessibility) |
| C (hold, with a ranged weapon) | Shelter near cover; hold Aim to peek, release Aim to tuck |
| Right mouse (hold) | Aim: mouse motion turns you any direction while WASD keeps moving you (no cursor); aims a tank's turret |
| [ / ] | Tank turret left / right |
| Space | Jump on foot · handbrake in cars · climb in helicopters |
| Shift | Descend in helicopters |
| E or F | Action: get in/out of vehicles (carjack, ride with a friend), or use the shop/property door you're at (paint shop: stop on its pad and pick a color, previewed on your car, which also repairs it and loses the cops; chop shop: just drive in) |
| Z / X / wheel / 1–9 | Previous / next / pick weapon |
| R | Reload (in vehicles too) |
| H | Horn (siren in emergency vehicles) |
| Q or . / , | Radio: next station or off / previous station (in vehicles) |
| T / M / Tab / Esc | Chat / city map / scores / menu |
| P | Phone (arrows + Enter work it, Backspace goes back) |

## License

The game's source code is released under the [MIT license](LICENSE), copyright DHarv44 and TlKGames.

The music (the radio stations in `content/radio/` and Redrock's soundtrack) and the voices (the voice
lines and their reference clips) are under [CC BY-NC 4.0](LICENSE-MEDIA.md): free to share and remix
with credit, not for commercial use.

Some other files are not covered by the MIT license. The sound effects are CC0 recordings from
Freesound, and the fonts come from npm under the SIL Open Font License or Apache 2.0. Each is listed
with its own license in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

GRIDLOCK is an independent game. It is not affiliated with or endorsed by Rockstar Games or any
other publisher.
