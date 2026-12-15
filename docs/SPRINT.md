# Sprint board

See [Roadmap health](ROADMAP-HEALTH.md) for the active list across all four branches at #639.

The coordinator runs the team as scrum master. The user is the product owner: they set the
priorities, and new ideas go to the backlog (docs/PLAN.md section O) unless they say otherwise.
The coordinator keeps this board current at each hand-off and reports status to the user. Every
issue the tester, QA/QC or the performance agent finds comes to the coordinator, who puts it on
this board or the backlog for the agent that should fix it; the tester and QA/QC never write code.
Roles and the workflow are in docs/TEAM.md.

**Scope rule (from the user):** work goes on the sprint only if it's important to the sprint goal
and can't wait in the backlog. Everything else waits in "Parked for sprint 2" or the backlog, even
when it's small or already started.

## Queues (the source of truth for who does what next)

**One feature at a time (the user, 2026-12-05):** "have our workers on one feature at a time, they
should not switch tasks in the middle of it. If I ask you to do something but we don't have a worker
available, put it in a queue. If I say add something to the backlog, it can wait, just add it to the
backlog." So nobody parks or reorders a feature in flight. New asks wait in the queue below; when a
builder sends READY, the coordinator hands them the next item and updates this list. "Backlog" means
docs/PLAN.md only.

**Checkout (the user, 2026-12-06):** nobody starts an item until they've checked it out by creating
its branch on origin, create-only (docs/TEAM.md "Checking out an item"). A branch on origin means
the item is taken, on any computer.

**Freeze lifted (the user, 2026-12-06 late):** five builders each own a group, worked in order
(below). The artists on this computer, Perf, the tester and QA/QC stay idle until the user says
otherwise; Artist 3 on the other computer is working (its brief is docs/ARTIST-3.md).
**Then, the same night, from the user: "when agents finish thier feature have them stop".** Each
builder finishes only the feature in hand, sends READY, and stops. The rest of each group waits in
the table below for the user's word. Worker F on the other computer is working again.

**Bayhaven only (the user, 2026-12-06): "From here on, we don't care about redrock or the other
universes, just Bayhaven."** New work and tests target Bayhaven; other universes only need to
compile. A failing check that only covers another universe goes to the coordinator, not fixed, and
doesn't block a merge. Queue 15 (Redrock's doctor) is dropped.

**Buildings are generated (the user, 2026-12-06):** anything with walls and a roof is made by the
city builder, like the city's own buildings; models are for props. The old building models stay
behind a switch (docs/ARTIST-3.md).

**Merging (2026-12-06):** a builder merges origin/staging into its branch once, checks it, and sends
READY. It doesn't keep re-merging while it waits. The integrator does the final merge and gives out
the changelog id and any PROTOCOL_VERSION or SAVE_VERSION number.

**Saves in early access (the user, 2026-12-06):** when a change breaks saved worlds, bump
SAVE_VERSION and let the worlds be wiped, rather than bending the change to keep old saves (no
append-only contortions). Characters and bought gear always carry over.

**Save progress to git (the user, 2026-12-06: usage is running low):** any session can be cut off
without warning. Every builder commits and pushes work-in-progress to its branch after each meaningful
step, and keeps a handoff file on that branch at docs/wip/<branch-with-dashes>.md (goal, done, next,
gotchas, commands and tests to run). The file is deleted in the READY commit, so it never reaches
staging. A fresh session given "continue <branch>" picks up from that file plus git log. The
coordinator keeps this board current at every hand-off.

Branches: feature → staging (the integrator) → `testing` (the integrator pushes it after every staging
update, the user's call 2026-12-05) → main after every green staging push until the user says otherwise
(the coordinator pushes it on the integrator's "GREEN <sha>").

### STATE (2026-12-15)

The shared baseline is Update 639, protocol 98 and save version 21. Branches 00–03 have landed.
See [Status](STATUS.md) for the performance changes and validation limits. Branch 04 has not started.
The 37 active cards include Speedway tuning and classes. Keep the existing course and race checks
separate from future validation of tuning, ratings and class eligibility.

### Historical handover (2026-12-10)

The branch inventory, owners and test results below describe that handover.

The numbered team stopped on 2026-12-06 (credits) and hasn't restarted. Since then the work has come
from TK (TlKGames), DH's own sessions and Ken (XeirzosDaVice, bug reports and ideas in PLAN.md
section O), straight to testing, staging and main. docs/STATUS.md "Shipped 2026-12-07 to 2026-12-10"
lists it.

- main = staging = testing, up to changelog #572, PROTOCOL 96, SAVE_VERSION 21. #551 (a touch
  steering wheel) was reverted in #552; the number stays unused.
- Shipped this week that closes queue items: crouch (32: #523-#529, Ctrl toggles, with shelter and
  peek behind cover), corn fields (23: #557 corn, wheat and sunflowers through the seasons; the
  scarecrow is left), lighter saves (43: #537, #541, #547, about a third smaller; re-measure against
  the guard).
- New since the handover, not on this queue: accounts and Postgres (#536, docs/ACCOUNTS-DB.md),
  multiplayer stall work (#515-#518, #537-#546), combat passes (docs/COMBAT-*.md), crash physics
  (#566-#572), phone controls in first person and the chase view (#548-#552; PLAN.md G).
- Roadmap (client/roadmap.ts) cleaned up on 2026-12-10: snow plows, the loading screen, name changes
  and corn fields came off as done; snowmen narrowed to the parks.
- Open branches with unmerged work (none active):
  - feature/melee-blunt: slice 4 (NPC and police melee), parked.
  - art/packing-plant: 2 commits from Artist 3 that the generated packing plant (#475) superseded.
    Check before deleting.
  - art/trees: tree variety, parked since 2026-12-04 with QA's two must-fixes open. The four-season
    trees (#555) may have replaced it; check before picking it up.
  - perf/limits-street-props, qa/rent-fixes-property-test: old (2026-12-04), superseded.
  - perf/wide-map-notes: Perf's notes only (docs/wip/perf-wide-map.md).
  - Seventeen other branches on origin are fully merged and could be deleted.
- Known flaky checks on CI (pass locally; GREEN* allowed for these only): kids "out front of it" (51),
  medics ambulance stuck in traffic (44), rinks kid draw (52), revive kneel.
- Leftovers still open: rink (52), snowmobile (53), plows (54), speedway slice 3 and art pass
  (PLAN.md speedway entry), Artist 3's vehicle art (PLAN.md).

### Last sprint's roles (for history)

| Who | What they did last, and what waits for the user's word |
|---|---|
| Worker A | Stopped. Last: the caroling choir (49, #472). Done: kids + Children's Home (24, #460), street crowds (#449), medics fix (#451). Waiting: scarecrow (23), bay doors (33), fireworks (22; the sound download needs the user's OK), rural traffic (40) |
| Worker B | Stopped. Last: the snow plow finish (#477: orange beacons, blade-width clearing; leftovers in queue 54). Done: snow plows (5, #461). Waiting: snow that stays (16), snowmen in yards (17) and igloos in camps (21) (models on staging, not placed yet), snowballs (18), sleighs (19), ambulances and fire engines on the map (48); then Nicky Claus (20), El Gordo (25) |
| Worker C | Stopped. Last: skating rinks (14, #473; leftovers in queue 52). Done: holiday songs only in their month (45, #466), driver's arm and 95° arc (#446), north-up minimap (#447), Snotify shuffle dedupe (#448), first person at the wheel (#454). Waiting: Swifty bubbles (35), pad previous station (38), crouch (32), Swift watch (36) |
| Worker D | Stopped. Last: snowmobiles (11, #476; leftovers in queue 53). Done: Coldwater State Prison (#458) and breakout (#586). Waiting: jail time-skip (12, design to the user first). Ranching and livestock sales completed (13, #589). feature/melee-blunt slice 4 stays parked |
| Worker E | Stopped. Last: the speedway, slices 1-2 (#478 site, #481 races; design in docs/SPEEDWAY.md, E's calls per the user). Slice 3 (pit tuning stop, classes) is in PLAN.md, not started. Done: weather grip, wet roads, handbrake, busy vs back roads (28, #452); new games start in the real month, day 1 (46, #463); parallel checks (test-all --jobs). Waiting: bridges like other roads (30) |
| Worker F (other computer) | Active (team 2). Done: trailer-physics (#438-#440), default volume (#445), towing checks (npc-tow back in every run), trailer wording (#450), rejoin starter kit (#456), starting month (#457) |
| Artist | Idle. Snowmen and igloo models on staging (art/snowmen, art/igloos) |
| Artist 2 | Idle. Melee weapons, sleighs, Nicky's sleigh, the festive heli, the Swift watch, gift box, wrecked sleigh and kids models all on staging |
| Artist 3 (other computer) | Stopped; its order is done. Shipped: vehicle interiors (#467-#471), rural buildings generated by the city builder (#475), window tint (#479). Its leftovers (dirt bike gauges, trawler and lobster boat helms, tow trucks) are in PLAN.md, unassigned. Brief: docs/ARTIST-3.md |
| Perf | Stopped. Last: delete games (50, #474) and the Oct 1 start-month fix (#480). Save size over the guard (43) waits for the user's word |
| Integrator | Stopped after merging #481. Merges READY branches, gives out changelog/PROTOCOL/SAVE numbers, sends "GREEN <sha>" after green CI (GREEN* for a known flake) |

**Team 2's branches** (Worker F's; none open right now) are merged only by
Integrator 2, once Coordinator 2 confirms the user has tested them. The Integrator (team 1) leaves them alone.

### Waiting to merge

Nothing.

Testing (the user, 2026-12-06): the integrator runs only tsc, the build and the checks a merge
touches (`node scripts/test-all.mjs --jobs 8 <checks>`), then pushes staging. GitHub's matrix run is the
full sweep and the gate for main.

### Branches

Main follows every green staging push until the user says otherwise (the integrator can't push main;
the coordinator does on GREEN). See "STATE" above for where main is and which branches are open.

### Queue (handed out as builders finish; the suggested owner has the context)

4. (done #430) fixes/boom-sounds: grenade and molotov stop playing water (Worker B)
5. (done #461, finished in #477) feature/snow-plows: utilities depot, 8 plows, main roads first. The user: "utility vehicles should be placed on the map as they drive around": plows (and any other city utility vehicle from the depot) show as moving icons on the map and the minimap (Worker B)
8. (done #433) The deep-snow look (Artist, after December lights)
10. (done #458, Coldwater State Prison, PROTOCOL 80) feature/prison, after east-country (Worker D)
11. (done #476, Worker D; leftovers in 53) feature/snowmobiles
12. feature/jail-timeskip (design to the user first) (Worker D). Coldwater breakouts are done (#586).
13. Done #589. Ranch care, livestock auction and packing plant sales. Ranch staff professions fixed.
14. (done #473, Worker C; leftovers in 52) feature/ice-rink
15. (dropped: Bayhaven only) Redrock's doctor too slow (Worker D)
16. Deep-winter snow (#582). Ground cover survives dry cold spells and room reloads. Road clearing and spring thaw remain independent.
17. Snowmen appear in yards (#486) and on park lawns (#581) while snow lies on the ground.
18. feature/snowballs: players make and throw snowballs (whoever frees first)
19. feature/sleighs: sleigh horses and horse-drawn sleighs on snow (whoever frees first; models READY on art/sleighs, sizes and seats in art/sleighs-art.md)
20. feature/santa: in December, Nicky Claus (Santa; Swiftbox's lawyers took the name) and his reindeer fly over the city now and then, dropping gifts players can pick up. Each flight is a chase that escalates: one police helicopter, then more police, then Swiftbox's Halyard, then everything. Players can protect him by shooting the chasers, and he can be shot down: the sleigh crashes, the gifts spill, and he's back next December (whoever frees first; models from an artist). Lore, the chase steps and lines: docs/SANTA.md
21. Igloos in the homeless camps: when snow lies in winter, a few camp shelters become igloos, melting back to tents when it thaws (Artist; camp code in server/game/campLife.ts, render/campView.ts). The igloo models are on staging (art/igloos: camp_igloo_dome and camp_igloo_ridge in park.glb); swapping them in is still to do.
22. Fireworks on New Year's and the Fourth of July: shows over the city at midnight on New Year's Eve and after dark on July 4 (anyone; real recorded firework sounds need the user's OK before download)
23. Seasonal corn shipped in #557. Harvest stubble followed in #581. The scarecrow remains. Original scope — corn fields on the farms; a scarecrow in the middle of one follows the player, moving only while the player isn't facing it (after east-country lands, since the farms move there; scarecrow and corn models by Artist 3)
24. (done #460, PROTOCOL 81) Kids in the city: census children out in the world (blocky, about half height), walking with their families, at school and playing in yards and parks, and the Bayhaven Children's Home (an orphanage). FIXED RULE: kids can never be hurt or targeted by anything (shots, cars, explosions, melee, falls); vehicles brush past them, aim skips them, and they run inside when violence starts near them (anyone; kid models by Artist)
25. El Gordo de Navidad: a December mission. Kids from the Children's Home ask the player to protect Nicky Claus (the caroling choir asks, item 49); the player or party spawns in festive attack helicopters beside the sleigh and escorts it through the chase; success = his last drop over the Home (after items 20 and 24; helicopter model by Artist 2; details in docs/SANTA.md). Not started: the user will do the El Gordo mission later; Nicky Claus (20) waits with it
28. (done #452, Slippery when wet) Snow a bit more slippery, and rain too: the user: "make roads in snow a bit more slippery" and "rain should be a little slippery too". Rain already leaves a touch of slip (#399) that the user didn't notice: make wet roads noticeably (but only a little) slippery while it rains and for a while after. Lower grip on snowy streets a notch, keeping slush lanes grippier than fresh snow and vehicle traction differences (shared/sim/snow.ts, VehicleSpec.traction in universes/*/vehicles.ts) (whoever frees first; small) Also the handbrake: the user: "overall, dial E break back a bit. E break in the snow and rain should also be adjusted accordingly". Soften the handbrake everywhere a bit, and scale it with the same wet and snow grip so it slides more in rain and snow (handbrake in sim/physics.ts stepVehicle). And by traffic: the user: "in weather, roads that are traveled more have less of the weather driving effects, but things like back alleys and residential roads should be effected more". Busy roads (main roads, avenues) lose less grip in rain and snow; alleys and residential streets lose more. Use the street's class and how much traffic actually drives it, for snow depth, wet slip and the handbrake alike.
30. Bridges like other roads: the user: "Why are bridges so different than other roads? No snow on brigdes... make bridges like other roads. Bridges should be slipperier in bad weather". Bridge decks are drawn on their own (render/water.ts), apart from the street ground (streetGround.ts) and the per-street snow (shared/sim/snow.ts, server roadSnow.ts), so they get no snow, tracks or slush. Give bridge decks the same road look and snow, tracks and plowing as streets, plus extra slip in rain, snow and freezing weather, since bridges ice first (whoever frees first; Worker B knows the snow code)
32. (done #523-#529 by TK: Ctrl crouch, toggle by default, shelter and peek behind cover) feature/crouch (Worker D, after melee-blunt): the user: "we need to add crouching to the game". A crouch action on foot (keyboard and controller, in both layouts, with no clash: check controls.ts and layouts.ts), toggle or hold per the settings. Crouched: slower walk, a lower body and camera (first person too), steadier aim, quieter, so NPCs and police notice you less, and low cover (walls, cars, planters) actually blocks shots at a crouched player. Blocky crouch pose and crouch-walk, seen by everyone (protocol). Sprint or jump stands you up (whoever frees first; Worker D knows combat and AI)
33. feature/bay-doors: the user: "bay doors have buttons next to them. the bay doors buttons should open or close the doors". Today the roller shutters on industrial fronts are painted by the building shader (render/buildingStreetFloor.ts), with a push-button box from render/industrialKit.ts beside each: decoration only. Make each one a real roller door: press the button (the action, like any door) and it rolls up or down with a motor sound, everyone sees it (protocol), and an open bay shows a real ground-floor interior behind it (the generic workshop/warehouse floors, world/genericInteriors.ts) that people and vehicles can enter. Closed doors block. Keep it cheap: only nearby bays become real doors (whoever frees first)
35. Swifty talk in bubbles: the user: "chatting with people or swifty should be the same... the little chatbubbles". Talking to a Swifty (walk up and talk, its shouts when robbed or knocked over, self-aware ones too) uses the same comic speech bubbles over it as talking to people (hud/talk.ts, game/faceTalk.ts, hud/meetCard.ts), not a different display. Find where Swifty lines show today and route them through Talk (whoever frees first; small)
36. feature/swift-watch: the user: "we need a watch in the game. A Swift brand ... Like the song 'Little Computer' it shows your heart rate, monitor, health.. stuff like that" and "it also talks to you occasionally". (Little Computer is Swifty's song on the mullet station, album Priority Route; listen to it for the feel.) A Swiftbox smartwatch (name it in the brand voice, e.g. the Swift Pulse): bought like gear and owned for good; worn on the wrist, seen by everyone and up close in first person; raise your wrist (the action, through the controls list) to see its face: heart rate that really follows what you're doing (sprinting, fights, chases, getting shot, sleeping), health, the time and date, steps, and stats in the same vein. It talks now and then in Swifty's cheerful even voice, in the same comic bubbles as everyone (item 35), never during a cutscene and never more than every few minutes, e.g. a heart-rate spike in a chase: "Elevated heart rate detected. Have you considered Swiftbox Calm?"; after a fight: "Great workout, [name]! That's 4 minutes of cardio."; at low health: "Your health data has been shared with our insurance partners."; idle: "You've been sitting for 40 minutes." Lines go in pack data (nouns), the triggers in the engine. Watch model by Artist 2 (whoever frees first)
37. (slices 1-3 done #423, #426, #434; slice 4, NPC and police melee, parked) feature/melee-blunt (Worker D, started; four slices, a READY each: phased server swing sweeping the arc with light/heavy, reactions everyone sees and new pipe/crowbar/club/nightstick; block, dodge and soft lock; animations, hit-stop and sounds; NPC and police melee. Findings: notes workerD-melee-blunt-findings.md): the user: "game play with blunt objects is terrible... fix it up". Start by playing it and listing what's wrong. Then make bats, pipes, crowbars, clubs, fists and the rest feel AAA: a proper wind-up, swing and recovery per weapon weight; hits land along the swing arc (not a range check) with honest reach; heavy hit-stop, camera kick and hit reactions (stagger, knockdown on heavy swings) that everyone sees; light and heavy swings; blocking and a dodge; soft target lock or aim assist on foot; NPCs and police use blunt weapons properly too; good first- and third-person swing animations (client/game/meleeHit.ts, combatFeel.ts, render/fpWeapon.ts, aimAssist.ts). Recorded impact sounds: approved by the user (CC0, Freesound)
38. Controller radio, previous station (small, whoever frees first): after fixes/radio-off-reload the Default pad has Next station on D-pad down in a vehicle and Previous unbound (every car button is taken). Make tap D-pad down = next and hold = previous, and list both in the controls list; also split the classic pad's shared X (Hitch and Reload)
39. (done #449, Busier sidewalks; the medics fix it needed is #451) Street crowds back to the old level (the user: "Yes, queue it", 2026-12-06): since #414 the wide map holds about 204-214 pedestrians at the usual observer spots against about 264 before, because the same residents are spread over the new land's homes (pedCap 260 and the zones' pedDensity didn't change). Make the streets near players as busy as before the wide map, on the wide map and after east-country, without raising the server tick cost Perf is fixing (ResidentPool, residentPool.ts; Perf's numbers in docs/wip/perf-wide-map.md on perf/wide-map-notes) (Worker A after east-country; knows the wide map)
40. Rural traffic (partial, #591 adds tractors, Swiftbox vans and trucks, sheriff patrols and the robot delivery boundary. The wider fleet below remains open). Original scope (the user, 2026-12-06: "the rural part of the map needs traffic. no swifty bots, swift deleivery trucks for sure, add additional vehicles that make sense for that region"). The east country's roads get their own traffic mix, as country zone data (nouns in the Bayhaven pack, not engine code).
    - No Swifty delivery bots out there.
    - Swiftbox Vans and Trucks for sure.
    - Mostly the vehicles we already have that fit: Haymaker Pickup, Homestead Wagon, Bastion SUV, Dirt Bike, Box Truck, Hauler Rig and semis.
    - Pickups towing horse and stock trailers (Worker F's trailer physics).
    - New country vehicles, models by Artist 2 (vehicle lane): a farm tractor (slow, holds up traffic), a tractor with a hay wagon, a cattle hauler semi, a grain truck, a milk or fuel tanker, a rural mail carrier, a school bus, and a dually (art/dually.py exists) as a common pickup.
    - Density lower than the city, but the roads never feel empty near players.
    - Keep the server tick cost flat (Perf's budgets).
    Owner: Worker A, who knows the east country and traffic. Bayhaven only. Not started; waits for
    the user's word.
41. (done #457, Pick your starting month) Choose the starting month for a new game (Worker F).
42. (camera done #454; interiors done #467-#471 by Artist 3. Left: the passengers/seat check below, Worker C, not started) First-person driving camera and car interiors (the user, 2026-12-06: "the camera is inside the drivers head", "it should be just like when the player is walking around. We should see passengers in the car for sure", "this issue was supposed to go with the car interiors missing"). This is the MUST-FIX from #406 that was folded into feature/lean-out on 2026-12-05 and slipped through: lean-out never touched seated.ts or cabinGlass.ts.
    - Vehicle interiors: moved to Artist 3 on the other computer and widened to a full overhaul (the user: "have the artist on the other machine do the interior work", "It needs to be more than this. it needs to overhaul the vehicles interiors"). The work is on feature/vehicle-interiors, in five PR slices ahead of the building conversion: cabins built from parts, a dash per dash kind, live gauges and wheel, signature interiors, and LOD. Details in docs/ARTIST-3.md.
    - Make the first-person camera in a vehicle match first person on foot.
    - Show passengers fully, hiding only your own head, for you.
    - Check every seat and vehicle class. The #446 arm must still look right. Owner: Worker C (fixes/fp-driver-camera), after its current item, then stop.
43. (saves about a third smaller since #547; re-measure against the guard) Save size over the perf guard's limit (the integrator, 2026-12-06). Staging at 55e57934 already saves 4333-4349 KiB against the 4300 KiB limit (street crowds #449 adds only about 4-16). Likely the wide map or the east country. Find what grew and shrink the save; don't raise the limit without the user's word. Logs: T:\Dev\gridlock-logs\2026-12-06\perf-guard-staging-55e57934-*.log. Owner: Perf, when the user restarts work.
44. Ambulance stuck in stopped traffic (Worker A, 2026-12-06). The medics check fails 1 of 8 spots: spot 0 at (1217, 989), where the ambulance sits in stopped traffic and never reaches the victim. Worker B reproduced it on a branch with no kid code, so it's a staging bug that kids-in-city only exposed by moving the spots. Fix: ambulances (and other sirens) get past stopped traffic, by traffic yielding or the ambulance using the other lane or the curb. Owner: whoever the user restarts first; Worker A knows the medics code (#451). Another data point (2026-12-06): at spot 1 (1037, 248) the ambulance was called at 3 s from 603 m away and a medic reached the player at 46 s, after they were already wasted.
45. (done #466) Holiday songs only in their month (the user, 2026-12-06: "songs in the Christmas folder should only play in december. if holliday channel doesn't have a holiday that month it doesn't show up").
    - Songs in a station's Christmas subfolder play only in the game's December. That includes ones shared to another station, like "Ho" on KISS (`"from": "holliday"`).
    - Holiday FM shows in the station list (car radio, Snotify, pad next/previous) only in a month where it has a playable holiday song. Today that's December only.
    - Make it data: the subfolder → month mapping lives in the Bayhaven pack (radio.ts), so other holidays can be added later as folders.
    - Use the game calendar's month, not the real-world month.
    - Leaving a holiday month mid-song lets the song finish. Then the station drops out, and a radio tuned to it moves to the next station.
    - Owner: Worker C, in progress on feature/holiday-months; the integrator knows server/radio.ts (#455, #459).
46. (done #463; reopened games with no save fixed in #480) New games start in the real-world month, on the 1st (the user, 2026-12-06: "New games should be created starting in real world month, 1st day of the month").
    - The new-game month picker (#457, front/screens/games.ts) defaults to today's real month instead of the pack's calendar start month. Today that's December.
    - The game always starts on day 1 of the chosen month.
    - The host can still pick another month.
    - Owner: Worker E (fixes/start-real-month).
47. (done #482) Map pins for the new country places, and the prison's own icon (the user, 2026-12-06: "are all of our new buildings on the map as waypoints? Prison?", then "Queue it").
    - The prison is pinned today as "Coldwater State Prison", but with the county jail's verb icon (grey J) and the shared Jail legend toggle. Give it its own icon and legend row, in pack data (MapIcon, ServiceSpec.mapLabel), so the jail and the prison can be told apart and toggled apart.
    - The livestock auction, packing plant and speedway are reserve sites (country.ts RESERVES) with no pin, even where Artist 3's buildings stand. Pin each one by name, with an icon and legend group, as pack data (like ZoneSpec.premises icons). The engine must not name the reserve ids (nouns and verbs).
    - Pins only; no new places to visit. When one gets a real service later, its service pin replaces the reserve pin.
    - Check the big map, the minimap, the legend toggles and zoomed-out clusters.
    - Owner: whoever the user restarts; small.
48. Ambulances and fire engines on the map (the user, 2026-12-06: "are all city utility vehicles showing up on the map?", then "Queue it").
    - Today the maps show only the tow fleet (towing.ts recoveryMarker), buses and trains; snow plows and sweepers arrive with feature/snow-plows (protocol `works`, hud/worksMarks.ts).
    - Station ambulances and fire engines (systems/stationFleet.ts) show as moving icons on the big map and the minimap, with a legend toggle each. Show them at the station and on calls alike, like the tow trucks.
    - Build on the snow-plows `works` marker path once it lands, rather than a third way of sending vehicles to the maps.
    - Police stay off the map (GTA2: no cop blips). Garbage trucks are plain traffic, not a city crew, so they're out of scope.
    - Keep the snapshot small: a few units, positions rounded.
    - Owner: whoever the user restarts, after snow plows merge; Worker B knows the works markers.
49. (done #472) The Bayhaven Children's Home Choir out caroling (the user, 2026-12-06: "We now need to form the kids choir", "The kid's choir should show up randomly in december in residential areas and go around the neighborhood singing carols", "the choir sings their own songs", "kids should be holding candels in their hands", "If a player comes around on foot if they aren't already singing El Gordo, their next song will be El Gordo and player can choose to help santa").
    - Who: kids from the Children's Home (census kids living at the Home, from kids-in-city 24), with a grown-up from the Home's staff walking with them. The kids-can't-be-hurt rule holds throughout.
    - When and where: in the game's December only, now and then, in a residential neighborhood. They walk the sidewalks from house to house, stop at doors and sing, then move on, and go home to the Home at the end.
    - What they sing: only their own songs from the radio files: "We're Not Leaving", "El Gordo", "Merry Christmas, Mister Devil" (artist Bayhaven Children's Home Choir in holliday/tracks.json; read the list from there, so new choir songs join by themselves). Sung live from the group as positional sound, heard by everyone nearby.
    - Candles: only the caroling choir kids hold candles (the user: "only the kids in the choir that are singing should have candles in their hands"). Other kids in the city never carry one. Each choir kid holds a lit candle while out caroling: a small warm light with a flicker, and only a few real lights for the whole group, for cost. Prop model by an artist.
    - El Gordo hook: when a player comes near on foot and the choir isn't already singing El Gordo, El Gordo is their next song. After it, they ask the player in speech bubbles to help Nicky Claus; the player can say yes or no. Yes starts the El Gordo de Navidad mission (25) for the player or party. Until 20 and 25 exist, they sing El Gordo and the ask is skipped.
    - Everyone sees the same choir (protocol). Owner: Worker A (feature/kids-choir). Done, #472.
50. (done #474) Players can delete their games (the user, 2026-12-06: "allow players to delete their games"). Today nothing in the Games screen or the lobby deletes a saved game.
    - Who: the game's host (whoever created it) deletes it from the Games screen, behind a clear confirm that names the game and says it can't be undone.
    - Not while anyone is in it: the game must be empty, or deleting it ends it for everyone with a plain message.
    - What it removes: the world save on the server, and the game from every list (yours, recent, public).
    - What survives: characters and everything bought. Players who had things in that world get them settled into their profiles the way a world reset does (server/reset.ts: places refunded, bought items to a safe deposit box, own cars to storage), with the usual join note.
    - A player who only joined someone else's game can remove it from their own list ("forget"), without deleting it for the host.
    - Owner: Perf (feature/delete-games; the user: "give the delete game to the next idle agent").
51. Kids check flake on GitHub, parked 2026-12-06 (credits). "the children's home's kids out front of it, in its clothes" fails now and then on CI only. Locally it passes every time after A's two fixes (#kids-flake: grief side-picking; kids-home-out: the Home's kids losing the 8-kid street cap to neighbors). Main is pushed past it as GREEN*. Find what differs on CI (timing, the job's check mix, the seed). Owner: Worker A when work restarts.
52. Skating rink leftovers (from C's #473 READY):
    - tune the skate pose;
    - check the rink music by ear;
    - skaters spawn only as you approach, so nobody comes out if you're already at the rink at 7:00;
    - the hut menu doesn't close when you teleport away;
    - art for the skates item and for skates on the feet (an artist).
    Owner: Worker C when work restarts.
53. Snowmobile leftovers (from D's #476 READY):
    - the sled sounds are borrowed: real recorded CC0 sounds need the user's OK to download;
    - first-person handlebars and gauge (art);
    - NPC passengers;
    - sold only in winter.
    Owner: Worker D when work restarts.
54. Snow plow leftovers (from B's #477 READY):
    - plows have no fuel system and never refuel;
    - a street's plowed cuts all share one snow depth;
    - side streets wait while snow keeps falling steadily, so they can stay deep in a long storm.
    Owner: Worker B when work restarts (knows the snow code: shared/sim/snow.ts, server roadSnow.ts).
55. Rinks check: force one parent-and-kid pair (the integrator, 2026-12-06). Whether a skater brings a
    kid is a random draw (rinkSkaters.ts), so a CI run can get none and "kids never go down" fails with
    nobody to test. Make the check spawn one pair. Owner: Worker C; small.
56. Christmas lights on street lamps, left from #484/#486 (the user asked for "more christmas lights
    around the city"; B, 2026-12-06). Wrap lamp posts on the main and shopping streets in December. Lamp
    posts can be knocked down, so a downed post's bulbs must hide with it, not float. Snowmen in the
    parks are also left (item 17). Owner: Worker B (knows render/holidayLights.ts).

## Sprint 3 (started 2026-12-04)

**Goal:** playing together. Find each other in every view, play bar games at your own pace, and streets
that don't pop in around fast drivers. Ship it all to main as rc-3.

**Scope rule:** this board holds only these items. A bug in one of them goes back on that item, not a
new row. Anything else goes to the backlog unless the user says "this sprint".

| Item | Why it's in the sprint | Owner | State |
|---|---|---|---|
| Finding other players (map icons, chase/first-person markers, follow waypoint) | The user's ask; top of sprint 3 | Worker B | Done, on main |
| Bar games: step away and come back, 60 s turn clock | The user's ask; high priority for sprint 3 | Worker A | Done, on main (#353) |
| Traffic pops in beside and behind fast drivers | The user's ask; the user set it for sprint 3 | Artist | Done, on main (#358, #361) |
| Homeless camps too organized | The user's ask; the user set it for sprint 3 | Artist | Done: #344 with the leavers fix and more scatter on main (daa8173b); camps.ts deterministic, CI green |
| The blue band at eye level (ground past 80 m) | The user's ask: "what is this blue?? fix it" | Worker A | Done, on main (#350, #362) |
| Swiftbox robot stuck behind a crowd | Carry-over from sprint 2 (a delivery that never arrives) | Worker A | Done, on main (#360) |
| Stray gamepads drive the avatar | Players with extra devices can't play (walks and fires on its own) | Worker A | Done, on main (#356) |
| Minimap turns with the player (setting for north-up) | The user put it in this sprint | Worker B | Done, on main |
| Any player can revive another player, crew or not | The user put it in this sprint | Worker B | Done, on main (#354) |
| Default radio station setting (Off included) | The user put it in this sprint | Artist | Done, on main (#359) |
| Tanks seat six | The user put it in this sprint | Artist | Done, on main (#355) |
| On-foot combat pass, chase and first person (grenades too) | The user asked for it now; all four slices | Workers A-D | Done, on main (#364 molotov fire, #365 first-person gun, #366 combat feel, #367 grenades, #368 fights; PROTOCOL 53) |
| Zoom in and out in the chase view | The user put it in this sprint | Worker A | Done, on main (#351) |
| First-person field of view slider and mouse sensitivity settings | The user put them in this sprint | Worker A | Done, on main (#352) |
| Track a Swifty delivery on the map (robot + dotted route) | The user put it in this sprint | Worker B | Done, on main (#349) |
| Sellow: floor shown, buy anything from the phone, an obvious way to buy an apartment | The user put it in this sprint | Worker B | Done, on main (#357) |
| A dropped bought item loses "bought" | Breaks the rule that bought gear is owned for good | Worker B | Done, on main (#343) |
| rc-3 to main | Milestone 3 | Coordinator | Done: sprint 3 closed 2026-12-05, everything on main. Sprint 4 is planned with the user |

## Sprint 2 (closed 2026-12-04: rc-2 on main b50ca8f8)

**Goal:** tests we can trust, and the user's own asks from sprint 1: the source-code link, the full
changelog history and the reset-a-character design. Finish street props, which is nearly done. Ship it
all to main as rc-2.

**Scope rule:** this board holds only these items. A bug in one of them goes back on that item, not a
new row. Anything else goes to the backlog unless the user says "this sprint".

| Item | Why it's in the sprint | Owner | State |
|---|---|---|---|
| Swiftbox and compass must-fixes (carry-over) | QA must-fixes; deliveries after a death | Worker A | Done: #336 on main; #340 "Swiftbox never drops your order" on staging, tester PASS. The stuck robot moved to sprint 3 |
| Smarter tests: what changed, nightly + RC full runs, parallel CI, first-run annotation, scripts out of ./data | The user's ask: stop running every test on every push; CI flakes block merges | Integrator | On staging (dbadd4de); the new workflow works (client-only pushes run 0 checks). Nightly starts once it's on main |
| Smarter tests: test-only deterministic AI | Ends the random-crowd flakes (burnout, stalker and an unnamed one) | Worker A | On staging (29d38984): perf PASS, QA CODE OK; burnout, stalker and determinism are back in the checks. coop.ts red 1 in 8 is a real bug (a phoned Sit-Down has no brief): Worker B fixes it on fixes/payphone-meet |
| Source-code link and full changelog history in the menus | The user's asks | Worker B | On main as #335 (99ad91fd). QA must-fix: choosing an update below an open one leaves the highlight on the wrong row (whatsNew.ts:31). Highlight fix on staging (f72afa53, folded into #335); goes to main with the next push |
| Reset a character's progress | The user's ask; the user chose sprint 2 | Worker B | On staging as #338 (d77c81c4). Follow-up: on a phone, the row must say it can't be undone |
| Perf fix 4: street props | Nearly done; the chase view is 0.8 ms faster | Artist | On staging as #337 (ec79f322); QA STAGING OK |
| Mouse cursor on foot so keyboard-and-mouse players can use the phone | The user put it in this sprint | Worker A | Done: #341 on main. The cursor is always shown on foot; a right-hold turns you without ever counting as aiming |
| Street door leaves swing out through solid walls | The user put it in this sprint | Artist | Done: #342 on main (front doors open inward) |
| rc-2 to main | Milestone 2 | Coordinator | Done: main fast-forwarded to b50ca8f8, tagged rc-2 (QA, tester, perf and CI passed) |

## Sprint 1 (closed 2026-12-04: rc-1 on main e8f2c77d, patch 92d8374b)

**Goal:** fix what players see broken, make the game faster (splash screen, a performance
baseline and the fixes for the stutter and the frame rate players feel most), ship the homeless
camps and the first part of talk-to-anyone, fix the must-fix bugs QA/QC found in today's features,
and get it all to main as milestone 1.

**Milestone 1 (staging into main):** staging is well ahead of main (#298 onward). Once the rent
must-fixes and the camp fixes are on staging, the coordinator tags a release candidate (`rc-1`).
The tester, QA/QC and the performance agent check that build, and it goes to main when it passes
(the steps are in docs/TEAM.md).

| Item | Why it's in the sprint | Owner | State |
|---|---|---|---|
| Striped tires after driving (art/tire-stripes) | Visible bug | Artist | Done #320, tester PASS on staging |
| Black squares on a wrecked vehicle's wheels (check) | Possible regression from #320 | Artist | Not from #320; moved to the backlog |
| Worktree dev servers load models empty (feature/worktree-vite-models) | Blocked testing | Worker A | Done (tooling) |
| QA small fixes and spelling leftovers (qa/staging-pass-1) | QA must-fixes | QA/QC | Done #321 |
| Camp props (art/camp-props) | Camps | Artist | Done (art) |
| Keno nav wrap and lost mid-draw click (qa/keno-nav) | Visible bug | QA/QC | Done #322 |
| American signs on models (art/american-signs) | Was in flight; signs players read | Artist | Done #323 |
| Performance baseline and ranked fixes (docs/PERF-BASELINE.md) | Goal | Performance | Done |
| Splash screen load time (feature/perf-splash) | Goal | Worker A | Done #324 |
| Tire fix tidy-up (art/tire-tidy) | Leak fix in the tire work | Artist | Done (no changelog) |
| Game guide (docs/GAME-GUIDE.md) | Team needs it | Integrator | Done |
| Rent must-fixes; lease ends after 14 real days away (feature/rent-fixes) | QA must-fix; can lose players' things; milestone gate | Worker B | Done: merged into #315 (c51d9027) |
| Homeless camps, slices 1–3 (feature/camps-look) | Goal | Worker B | Done #331 + #332 (36ef5b04, PROTOCOL 49, SAVE_VERSION 15). Tester STAGING OK (reset keeps cash and gear; sleepers bedded at night) |
| Talk to anyone, slice 1 (feature/talk-to-anyone) | Goal | Worker A | Done #327 (PROTOCOL 47; camps-look renumbers at merge) |
| Front-menu once-over (feature/front-menus) | The user's ask; labels cut off and Back broken on the pad | Worker A | Done #328 (2275d072, PROTOCOL 48). STAGING OK from QA and the tester. Goes to main with rc-1. Tester MINOR (credit height measured once) → fixes/front-credit merged 6e936068 (folded into #328, no new id), tester STAGING OK |
| Splash follow-ups: no hang if the game chunk is gone after a deploy (feature/splash-followups) | Bug the splash work exposes on every deploy | Worker A | Done #330 (f2dc00e0). Tester STAGING OK; QA's look folds into the rc-1 review |
| Swiftbox and compass must-fixes (feature/fixes-compass-orders) | QA must-fixes in today's features | Worker A | d834f7be: QA CODE OK on every delta. Waiting on the tester's re-check (death, bust, distance, an unreachable order). PROTOCOL 50 at merge |
| Offline seller keeps a sold property in their save? (feature/offline-sale-owned) | Possible progress bug | Worker B | Done: not a bug (rebuilt from econ.owners on join) |
| Controller fires while the game isn't focused (fixes/pad-focus) | A pad used in another app fired the player's gun: lost ammo, unreliable tests | Worker A | Done #329 (f416ba6d). Tester STAGING OK; QA's look folds into the rc-1 review |
| Perf fix 1: saves off the game tick (perf/saves-off-tick) | The hourly stutter every player feels; now also holds the save-wipe fix | Worker B | Done #333 (94cfb0a7). Guard on staging: save capture tick 29.6 ms (limit 33) |
| Server safety net (fixes/server-safety-net) | The user approved it before rc-1: one bad message, address or console word can crash the server or a room (code review 1a) | Worker A | Done #334 (05de4766) |
| Perf guard yields between ticks (perf/tools-yield) | rc-1's guard run gave invalid save numbers: the async save never landed | Performance | Merged (c879ccd2), tools only |
| Perf fix 4: street props tiled, lighter models (perf/street-props) | Frame rate | Artist | Moved to sprint 2 (the user cut sprint 1 to the release); A/B still slower at eye level |
| Perf fix 2: eye-level draw distance (perf/draw-distance) | Frame rate, the biggest single gain; takes back #325's cost | Artist | Done #326 (eye-level draws −38–40%, CPU about −7 ms) |
| Perf guard checks (perf/tools) | Needed for the release-candidate pass | Performance | Done; front-load.ts port and temp-folder fix in progress |
| Changelog fixes for rc-1: main's ids restored, wording fixed, no key names (chore/changelog-rc1) | QA must-fix; What's new breaks for main players | Integrator | Done; the rent lines fold into #315 when rent-fixes merges |
| Release-candidate pass on rc-1 (the tester also watches for pop-in while driving fast) | Milestone 1 | Tester, QA/QC, Performance | QA: holds together; perf PASS (save tick 22.5 ms); CI green. ON MAIN (e8f2c77d, pushed by the coordinator). Follow-up patch rc-1.1: What's new pane at 1280×800, one typo, compass/Swiftbox must-fixes |

## Parked for sprint 2

- Smarter tests (the user's call: after rc-1 ships): tests chosen by what changed, the full suite nightly
  and on release candidates, game time instead of the wall clock, parallel CI jobs. PLAN O.
- Full code review, section 5 (scripts): never sprint work; sections 1–4 are done and in PLAN O.
- Perf fix 4: street props. WIP 212beb8f on perf/street-props. The cause was Chrome's Direct3D path
  having no multi-draw (about 6,000 real draws a pass). Now one InstancedMesh per shape: chase -0.8 ms CPU
  / -0.7 GPU, first person level within noise. Left: the swapped control run, merge staging, draw guard.
  Notes in side-session-notes/street-props-perf-handover.md.

Started or asked for, but not important to this sprint's goal. Nobody works on these until sprint 2
is planned, except to finish a step already in progress.

- **Tree variety** (art/trees): built; QA's two must-fixes (the blush color, species per universe)
  are waiting. The branch stays as it is.
- **Industrial details**: QA had already passed it before the parking, so it merged as #325; no
  more work on it this sprint.
- **Source-code link and the full changelog history** in the front menus: the user's asks. If
  Worker A already built them on the front-menus branch, they ship with it; otherwise they wait.
- **HUD polish** (map ring for owned services; inspector below the job box): from QA's commit
  2bd4d1e.
- **Perf fixes 3 and 7** (hidden groups and door leaves; shaders compiled while joining) and
  **load-time fix L1** (compressed files).
- **Talk to anyone, slice 2.** Done in #588 with the log and job contacts.
- **Reset a character's progress** (the user's ask; the user chose sprint 2): start over and keep
  the name and look. Needs a short design first: what goes, and owned places in others' games.

## Impediments

- **Testing is the bottleneck.** Dev-tooling and art-only items skip the tester. Code-only items
  QA can judge from the code get their QA review while they wait for the tester.
- **Messages cross.** Messages queue until a session's current step ends, so reports and
  instructions pass each other. It cost a repeat camps test and an art item started out of order.
  Fix: agents read every queued message before starting their next item; the coordinator re-sends
  one consolidated order when it sees an agent working from an old one.
- **Shared node_modules kept breaking.** It was emptied through a worktree junction twice. Fixed:
  every worktree gets its own install (all converted, 2026-12-04); the steps are in docs/TEAM.md.
- **A merge raised the frame cost.** #325 (industrial details) added 245 draws at eye level, found by
  the new draw guard after it merged. Fixed going forward: render and art branches get a guard run
  before MERGE; the eye-level draw distance (fix 2) takes the cost back.
- **Line endings flip.** Twice today a branch turned server/room.ts from CRLF to LF, so git showed
  every line changed. Fix now: a check before every READY (docs/TEAM.md). Lasting fix: the
  line-ending rule in the backlog, done when no branches are open.
- **Binary conflicts.** Two art branches rebuilding the same .glb conflict. The second rebuilds the
  file on top of the first, never by picking one side.

## Decided for sprint 2 (from the sprint 1 discussion)

- Sprint 2 doesn't start until the coordinator and the user have talked it through, after sprint 1
  closes (the user's decision).

- QA/QC's nice-to-haves go to the backlog by default; only must-fixes and bugs the branch itself
  caused go back to the branch (the user's decision).
- Items go to main as soon as the tester and QA/QC have cleared them on staging, without waiting
  for the end of the sprint (the user's decision). Steps in docs/TEAM.md.
- Smaller sprints, a written "done" checklist per item, QA's code read before the tester plays,
  a builder's checklist before READY, one slice per branch, load balanced across builders, and one
  consolidated order per agent (the coordinator's proposals).

## Retro notes (sprint 2)

- The scope rule held: the two items added mid-sprint (the foot cursor, street doors) were the user's
  own "this sprint"; every other ask went to the backlog, and follow-up bugs went back on their items.
- QA caught the first foot-cursor build turning "turn" into "aim" (hold-ups, scared people) before main.
- A test written off as flaky was a real bug (a phoned job nobody could brief); steady AI in tests exposed it.
- The changelog twice promised more than the code does; wording is checked against the code before merge.
- The shared dev server restarted once with no file change; not reproduced, and its output isn't
  captured (backlog).

## Retro notes (sprint 1)

- Scope crept from 17 planned items to 32: perf-dive fixes under a vague goal, a new row for every
  follow-up bug, agents' finds and idle-time work went onto the board. Fixed: the board holds only
  commitments; bugs go back on their parent item.
- Shipping waited on a second release candidate for small fixes. Fixed: a build that passes goes to main
  and small fixes follow as a patch. The coordinator pushes main.
- The coordinator's docs pushes raced the integrator's merges. Fixed: fewer, batched docs pushes.

## Retro notes (sprint 0, the nine-session day)

- Sessions pushing straight to main and picking their own changelog ids caused constant
  collisions. Fixed: feature branches, one integrator, ids at merge.
- Too many parallel sessions on one machine made testing noisy and merges race. Fixed: a smaller
  team with set roles and ports.
- Ideas the user mentioned went straight into production. Fixed: ideas go to the backlog unless
  the user says now.
- Sprint 1 is too big and is taking a long time (the user's note). From sprint 2 on, sprints are
  small: one focused goal, one or two items per builder (workers and artist), and a release to main
  at the end of each, so finished work reaches main sooner.
- Work outside the sprint goal crept in (trees, industrial details, quick wins). Fixed: the scope
  rule at the top of this board.
