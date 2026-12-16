# Saltmarsh Motor Speedway

The speedway on the east-country plot kept for it (country.ts RESERVES `speedway`, about x 1985-2973,
y 1317-1949). The user handed the design to Worker E ("Go with E, I won't check its design"), so these
are E's calls. PLAN.md "A speedway, after the east expansion" has the ask.

**Branches 01–02 · #663–664.** Stop in the amber bays on the garage side of pit road to fit parts and preview the rating. The through lane stays open. Pit service operates independently of the office hours. Select Stock, Sport or Open at the office. The server reads the fitted parts when the grid forms and rejects upgrades beyond the active limit. Older start messages default to Open.

The course fleet can enter every class. These temporary cars never get household registrations. Results stay up for 12 seconds, then loaners are collected. A driver still in the loaner returns to the original car if it was reserved, is empty and remains usable. A player who got out stays where they are. The course lap boards and purses remain shared across classes.

**Delivery history.** Slices 1 (#478) and 2 (#481) shipped, and computer drivers pass cleanly since #517. Slice 3 is designed below but not
started: the user put it in the backlog (PLAN.md speedway entry), with an art pass on the buildings.
Code for it was started and thrown away, so start from this plan.

## The place
- **Name and look:** Saltmarsh Motor Speedway, after the coastal flats it stands on. Our own name, with
  no real series, track or brand.
  - House colors: deep teal (#1f5d63) with signal orange (#e8742a) and white.
  - The scoring pylon and the grandstand fascias carry SALTMARSH.
- **One complex, three courses, sharing the oval's straights** the way combined circuits do:
  - **Saltmarsh Oval** (stock cars). About 1.7 km, a long oval:
    - Two 400 m straights and two 150 m-radius turns, 20 m wide.
    - The turns are banked 16° and ease from flat over the last 40 m of each straight.
    - It runs counterclockwise: left turns, as ovals do.
  - **Infield Course** (open-wheel):
    - Down the front straight into turn 1.
    - Off the banking at its exit, into a tight infield section: a hairpin, the esses, a long sweeper.
    - Back onto the back straight halfway down, then turns 3-4 and home.
  - **Grand Prix Course** (GT):
    - The front straight and turns 1-2.
    - Out through a gap in the outer wall early on the back straight, into an outer loop behind the back stretch (a fast kink, a chicane, a hairpin).
    - Back in through a second gap before turn 3, then home.
- **Front stretch:**
  - The straight on the side of the plot nearest the city's middle, with the grandstands outside it.
  - Pit road runs inside it, behind a low pit wall, from turn 4's exit to turn 1's entry.
  - The pit garages are a long row of bays opening onto pit road.
  - The control tower stands at turn 4's end of pit road, with the race office in its base.
  - The scoring pylon stands in the infield, across from the start/finish line.
- **Walls and fences:**
  - A concrete outer wall runs all around the oval, as tall as the banking plus a meter on the turns.
  - A catch fence stands on top of it.
  - The two gaps for the Grand Prix loop sit on the back straight. In an oval race nothing closes them: the open world is open.
  - Tire barriers stand on the outside of the infield and outer course corners.
- **Buildings:**
  - The city builder draws them all with the shared building shader. They are generated, not glb models: grandstand sections, the pit garage row and the control tower.
  - Walk-in interiors go where people go:
    - Slice 1: the race office (a counter, timing screens, trophies, benches).
    - Slice 3: the pit garages, where cars are set up for the track.
  - Walls, catch fences, tire barriers and the pylon's display are props, drawn by render/speedwayView.ts.
- **Banking:** Bayhaven's ground is flat, and the physics has no slope across a road. So the bank is two shared, pure things:
  - A turn and grip bonus in the banked turns (StaticWorld `bankAt`, read in physics stepVehicle). A car turns tighter and holds on harder there, so it can carry more speed, as on real banking.
  - The bank's height, for drawing (world/circuit.ts `circuitLift`, installed with the ground lift): the track ribbon is built at that height, and cars and people on it ride up it.
- **Map:** the speedway gets its own pin and legend row (a service with its own verb, `raceway`). The open reserve lots are named after it, as the prison's are, so the old "Speedway site" goes away.
- **Engine and pack:**
  - The pack (universes/bayhaven/speedway.ts) holds the nouns: names, sizes, colors, the courses' shapes as control points, the buildings.
  - The engine (shared/world/circuit.ts) lays out any service with a `circuit` on its reserve. It names no pack id.
  - Generation is arithmetic only:
    - Turns are rational-parametrized semicircles.
    - Corners are quadratic Béziers.
    - Points are spaced by arc length using sqrt, with no trig.
- **Ids and saves:**
  - The site's lots, buildings, obstacles and interior go after everything else's, as the prison's do (lotgen `later`).
  - SAVE_VERSION is bumped anyway, since the reserve's lots change.
  - Race state is not saved, except a short best-laps table (slice 2), so the save stays flat.

## Slices
1. **The site, drivable** (done, #478):
   - The courses, banking, walls, fences, tire barriers, pylon, pit road and buildings.
   - The race office interior.
   - The pin and legend.
   - Ground and big-map painting.
   - Check: `scripts/speedway.ts`.
2. **Races** (done, #481; server systems/races.ts, raceGrid.ts, raceDriver.ts; shared/race.ts; client hud/raceRows.ts, raceHud.ts):
   - Start one at the race office counter: pick a course, laps (3, 5 or 10) and how many cars (up to 8). It's announced to the room. Others enter at the counter within a minute. (Classes come with slice 3, when the car you bring matters.)
   - The grid: two by two behind the start/finish line. Players race the car they drove in, or the speedway lends one (a Brute on the oval, a Spyder on the Infield Course, an Arrow GT on the Grand Prix Course). Computer drivers fill the field. The cars are held through a six-second countdown, then the green.
     - Call: a standing start, not a rolling one. A pace lap needs every player to hold station behind a pace car, which the open world can't enforce. Each car's first lap is timed from when it crosses the line, so it's a flying lap either way.
   - Lap timing:
     - A car's progress is the nearest point of the course's line, looked for just behind and ahead of where it was. A car that strays more than 14 m past the edge makes no progress until it's back, and after 20 s it's out.
     - Two sector gates: a lap counts only over the line with both gates passed in order, never backing over the line.
     - The grid is lap −1, its gates passed: over the line from there starts lap one (untimed), so a car that's crossed it runs ahead of one still behind it.
     - The race HUD shows your place, lap, this lap's running time, your last and best, and the running order. The pylon shows the car numbers in order.
   - Computer drivers follow the line by pure pursuit, as the AI's own steering does. Each point's corner speed comes from the car's yaw limit (physics `rollingYawRate`, more on the banking), and they brake in time for what's ahead. They change lanes now and then, move over a lane for a car just ahead of them, and back out when stuck. Each has a pace of 86-98%. On the oval the cars run out of speed before grip, so only a pace under about 94% is slower there (laps of about 42-47 s in a Brute).
   - The flag falls when every car is home or out, 45 s after the winner, or as soon as every player is home or out (the computer drivers don't race on alone). Whoever's still running then is placed by how far they got, behind the finishers. "Out" is only wrecked, off the course for 20 s, or gone.
   - Results: the first three are paid a purse ($400 a lap for the winner, half for second, a quarter for third), and the room is told the podium. Each course's five best laps (players' only) are the board, kept with the room's save. Nothing else of a race is saved.
   - Check: `scripts/races.ts`.
3. **The tuning garage and classes** (#663 and #664):
   - The pit garages are a tuning stop. Pull into pit road in front of them and stop, and the tuning garage opens (the body shop's parts, fitted at the track: shared/garage.ts, server systems/carMods.ts).
     - Call: parts only, no paint. A new coat at the body shop also loses the cops, and the speedway shouldn't be a second place to do that.
     - Engine: a verb's `tunes` trait says where parts are fitted (the body shop and the raceway). The pit stop is `pit.boxes`, the stretch of pit road along the garages (shared/world/circuit.ts `inPitBox`). At a circuit the server fits parts only in the pit stop.
   - Classes. A car's rating comes from its tuned spec (shared/race.ts `rating`): top speed in km/h, plus 3× acceleration, plus 10× turning, plus 2× grip.
     - A stock Brute rates 235, a Spyder 246, an Arrow GT 258, a supercar 298. An engine upgrade adds about 10-35.
     - The race office's classes (`racing.classes`): Stock (up to 240), Sport (up to 265), Open (anything). Whoever starts a race picks one.
     - At the wheel of your own car when the grid forms, you race it if it's in the class; otherwise the speedway lends you one, and says why. The speedway's own cars are allowed in every class.
     - The tuning garage shows your car's rating and class as you fit parts.
   - Street races: not here. They're their own backlog item (docs/PLAN.md), open for the user to plan (how races are found and started, checkpoints, stakes, which universes). This slice leaves the engine ready for them: the tracker (shared/race.ts) takes any closed line, and the field, timing, purse and board are course-agnostic apart from the circuit lookup.
   - Pit checks run in `scripts/garage.ts`. Run `node scripts/test-all.mjs race-classes races race-field` for eligibility, loaner recovery, scoring and driving checks.

## Known limits
- Snow lies on open ground but not on the track ribbon. The speedway is kept clear, which is a call, not a bug.
- NPC traffic doesn't drive onto the track outside races.
