# Gridlock roadmap health

**December 17, 2026 · TlKGames/gridlock · [original audit at c0e149c](https://github.com/TlKGames/gridlock/tree/c0e149cd4efeef6c593be208032dbe3e909a7614) · Branch review through #730**

## Fireworks over Bayhaven · #721

Stand at the north shore V pier and look up toward the north in first person or chase view. Watch from midnight on January 1 and from 10 PM on July 4, using the last day of July if the month has fewer than four days. Each show lasts 50 game minutes. The final five shells burst together at 47 minutes.

Run `node scripts/test-all.mjs fireworks holiday-months calendar calendar-persistence softened-lightning`. On Low, cross midnight, join partway through each show and reconnect during the finale. Compare the sky with another player. Check for one finale, no replayed sounds and a clear sky at the end. Try Softened lightning, Reduced damage flashes and Off. Off hides the display while keeping sound available.

## Bayhaven Loop · #719–720

Select V under Transport on the north coast. Press E to board free and choose an optional job. Each sailing has five seats. Boarding opens on the hour and closes at 15 past. Use the ticket menu to cancel before departure. The ship returns at 55 past.

On an even hour, load a bay on Breakwater Freight. Check your container seal and unload at its listed depot in the pier menu for $140. On an odd hour, join the Bayhaven Star as cabin steward ($90) or café attendant ($105). Answer two requests at sea. The second opens at 35 past. Collect at V after the return.

Run `node scripts/test-all.mjs ship-employment service-shifts economy-payroll`. Test competing signups, missed sailings, working offline through arrival and duplicate pay requests.

Disconnect during boarding and again offshore. Reopen the same room and check the seat, inventory and balance. Stay disconnected through arrival while another player keeps the room running. Rejoin on the original pier and check that no passenger or boat duplicated. A missing deck sends passengers to the sidewalk.

Run `node scripts/test-all.mjs ship-voyage harbour persistence rooms`. The voyage check samples the hull at both tides on three Bayhaven seeds and exercises live and disconnected passengers across three restarts. Historical map checks exclude the Swiftbox interior added after the garage courts so the old room indexes can be compared directly.

## Full shifts at Swiftbox · #718

Load 8 parcels in a single shift for Rapid ($100) and 24 for Express ($200). Buy each motor in order. The buyer pays and the whole room benefits. At 6 AM, 2 PM and 10 PM the counter resets. Unlocks carry over. A parcel counts when it reaches its van, even if it spent the previous shift in transit.

Run `node scripts/test-all.mjs warehouse-shifts warehouse-line persistence save-off-tick economy-payroll`. The shift check restarts a jammed depot and a moving line, compares parcel IDs and routing history, and tests competing buyers. For three trucks per motor run `node --import tsx scripts/warehouse-shifts.ts --bench` on an idle machine.

Bayhaven seed 1337, one player, 300 warm-up ticks. Each motor delivered 24 parcels. The profiled run sampled warehouse JSON after belt moves. Times below are in milliseconds.

| Motor | Ticks for 24 | Peak bytes | Room p99 | Worst room tick | Worst Swiftbox update |
| --- | ---: | ---: | ---: | ---: | ---: |
| Standard | 1,689 | 941 | 8.95 | 17.35 | 0.20 |
| Rapid | 1,128 | 942 | 8.53 | 15.08 | 0.69 |
| Express | 678 | 943 | 7.02 | 13.60 | 0.12 |

An earlier run sampling saves every tick recorded one Rapid room peak of 88.28 ms, above 33 ms. Swiftbox peaked at 0.31 ms during that sample. The spike did not recur with phase timings enabled and its cause remains unknown.

## Swiftbox sorting line · #717

Enter Swiftbox Fulfillment on foot and press E beside the conveyor. Remove C3 on the starter line, start the truck and check the jam at B3. Have a second player place a right belt at C3, then restart. Eight unique IDs should end up split evenly between vans A and B. The next truck brings fresh IDs.

Run `node scripts/test-all.mjs warehouse-line deliveries interiors coop garage-interiors`.

## Farm operations · #716

At a wheat strip, choose a tractor or combine pass. Drive straight ahead. Stop, open the equipment menu and detach the implement. Moving without it must leave progress unchanged. Reattach and back up to the last worked section, or return the machine and resume from the field. Each paid tractor task costs $5 less than hand work. The combine is free.

A farmhand reserves one pass for 45 game minutes for the normal cost plus $12. The reservation survives leaving and rejoining. Try starting a second pass during that window and check for a single charge. The room clock controls unattended work.

Grain buyers bid $4–8 per bushel each day. Load a truck at the field, mark a buyer and stop within 8 m of G for an extra $2 per bushel. Leaving the truck keeps unsold grain on the lease. Verify the final balance after a reload.

Run `node scripts/test-all.mjs farm-equipment field-cycle trailer-backing ranch-business economy-payroll`.

## One field · #715

On foot, use a W marker to lease and plow one wheat strip for $30. Sow for $20 and optionally treat for $15. Check the countdown, leave the field and return after the season changes. Harvest and follow the field menu’s waypoint to the matching G marker. Check the current bid before selling. The lease ends at sale.

For the save and multiplayer checks, run `node scripts/test-all.mjs field-cycle farm-home calendar-persistence determinism`. The field check crosses August into September and compares uninterrupted play with a reload at every stage, including immediately before harvest.

## Terrain and water · #704–714

[Branch sequence, priorities and playtests](TERRAIN-WATER-704.md). The game roadmap groups the player features under Terrain and water. The final integrated audit is tracked in the branch plan.

## Historical snapshot at #701

The [in-game roadmap](../src/client/roadmap.ts) has **nine planned cards** and **nine in progress**. [Reel Deal](REGIONAL-FISHING-699.md) replaces the shoreline menu with an equipped rod and phone setup. Three rod holders are available on the coast, on piers and aboard stopped boats. Deep-sea rod fishing moved to What’s New in #713. [Fishing](COMMERCIAL-698-AUDIT.md) moved to What’s New in #698. [Work at the airport](CHARTER-696-AUDIT.md) moved to What’s New in #696. [Fly your own plane](HANGAR-695-AUDIT.md) moved to What’s New in #695 after [free practice](TRAINER-694-AUDIT.md) in #694. [Cars that take off](LAUNCH-693-AUDIT.md) moved to What’s New in #693. [Garages and back yards](SUBURBS-691-AUDIT.md) moved to What’s New in #691. [Drive through fences](FENCES-689-AUDIT.md) moved to What’s New in #689. [House Money](CASINO-688-AUDIT.md) moved to What’s New in #688. [Winter shelters](WINTER-687-AUDIT.md) moved to What’s New in #687. [Camp sweeps](CAMP-686-AUDIT.md) moved to What’s New in #686. [Street workers](NIGHT-685-AUDIT.md) moved to What’s New in #685. [New gangs](TURF-684-AUDIT.md) moved to What’s New in #684. [Residents’ health](HEALTH-683-AUDIT.md) moved to What’s New in #683. [Walk styles](GAITS-682-AUDIT.md) moved to What’s New in #682. [Rush hour](REGIONAL-681-AUDIT.md) moves regional commuting to What’s New in #681. [Outside hires](OUTSIDE-680-AUDIT.md) began filling business vacancies in #680. Airport work now includes [paid ramp shifts](RAMP-678-AUDIT.md) in #678 and [airport staff](AIRPORT-679-AUDIT.md) in #679. The court card moves to What’s New with ordinary fines in #675, hearings in #676 and good behavior and parole in #677. Overdue fine enforcement remains a separate follow-up. Gas station extras moved to What’s New with kiosks in #673 and fuel gauges and pump reactions in #674. Swiftbox moved to What’s New with doorstep deliveries in #671 and shop counters in #672. Send cash moved to What’s New with server settlement in #669 and O-Me in #670. Locked cars moved to What’s New with access rules in #667 and both skills in #668. Street races moved to What’s New with five selectable Bayhaven routes in #666. The separate Speedway follow-up from #639 moves to What’s New. Pit tuning arrived in #663. Update #664 adds class selection, rating checks and temporary loaners. See the [Speedway design](SPEEDWAY.md) and [class checks](../scripts/race-classes.ts). The original backlog below counts Speedway only once.

## Original backlog

Of the 56 cards on the [original roadmap](https://github.com/TlKGames/gridlock/blob/c0e149cd4efeef6c593be208032dbe3e909a7614/src/client/roadmap.ts), **53 meet their Bayhaven goals and three still need work**. The original list tracked upcoming work, so these counts measure only that backlog. Each card counts once regardless of size. They cannot tell us the percentage of the whole game built or how many weeks remain.

| Stage | Cards | Evidence required | In-game location |
|---|---:|---|---|
| Shipped | 53 | The original player experience works, even if follow-ups remain | What’s New |
| Close | 0 | One specific behavior remains to finish or verify | In progress |
| Partial | 0 | A promised part works, with substantial gameplay still missing | In progress |
| Foundation | 1 | A relevant asset, setting or related system exists | Planned |
| Planned | 2 | No dedicated implementation found on main | Planned |

## What to tackle next

1. **Playtest Weed Grow** with two players. Check the time to the first order, payroll and the balance between runner deliveries and rival interference.
2. **Check performance in a busy multiplayer room.** Recheck airport ground separation. The Branch 48 audit measured 21 m on both #725 and #726, below the required clearance of more than 40 m.
3. **Play hockey with six live clients.** Compare puck tracking and pass timing under latency.

## Evidence and limits

This is a Bayhaven review. Dallas is counted once because it had a card, and remains parked. The [engineering plan](PLAN.md) also tracks work outside these 56 cards, including performance, art and follow-up features. The original audit covers main at c0e149c. The original classifications include changes through #594. The #639 review compared the active list with the later update history and checked the menu links. It did not repeat every gameplay test. Update numbers refer to [recent changes](../src/client/changelog.ts) and [earlier changes](../src/client/changelogHistory.ts). The tables use the original titles so renamed and retired cards remain traceable.

### Changes since the previous report

- **#599–630.** The [Bayhaven checks](BAYHAVEN-REAUDIT-599.md) through the [camera audit](BAYHAVEN-REAUDIT-630.md) cover simulation, housing, traffic and rendering fixes. These changes leave the original backlog totals intact.
- **#631–639.** HUD, winter roads, phone layouts, loading and first-drive changes are covered by [Status](STATUS.md). The synchronized menu restores the Speedway follow-up and the historical notes at #573 and #580. The original circuit-racing card remains shipped.

### Historical counts by release

Branch counts below describe each release at the time. Use the live totals above for current planning.

**Update #598.** The [census and camera re-audit](BAYHAVEN-REAUDIT-598.md) covers ten years of household growth, save tracking for new arrivals, and rendering in all three camera views. Roadmap counts are unchanged.

**Update #597.** The [Bayhaven simulation re-audit](BAYHAVEN-SIMULATION-597.md) compares collision, movement, transit and NPC processing with #596. These performance changes leave the roadmap counts unchanged.

**Update #596.** The [resident index re-audit](BAYHAVEN-RESIDENT-INDEXES-596.md) found zero obsolete commutes after 30 days and reload on both seeds. The roadmap counts are unchanged.

**Update #595.** The [performance re-audit](BAYHAVEN-PERFORMANCE-595.md) covers room startup, annual census changes, commuter indexes and 16 simulated days. The 33 ms spike target remains open. The roadmap counts are unchanged.

**Update #594.** The [Bayhaven re-audit](BAYHAVEN-REAUDIT.md) covers payroll after moving, Sellow room availability, service households, camp returns and regression coverage. No new card was retired.

**Update #593.** Weed Grow completes the last of the original eleven partial cards on main. At that point main had 36 active cards and testing had 37 including the Speedway follow-up. The [room test](../scripts/weed-grow.ts) covers purchasing equipment, processing a batch, a customer sale, hiring, saving, crew permissions and rival interference. The [design](GROW.md) separates this playable scope from expansion ideas.

**Update #592.** Swiftbox secrets is the tenth of the original eleven partial systems. Its storm and salvage encounter also fulfill two related foundation cards. There are 37 active cards on main. Testing has 38 including speedway tuning. The [multiplayer test](../scripts/swiftbox-secrets.ts) exercises the pickup, disconnect, handoff, saved city, music and a second independent room.

**Update #591.** A bigger Bayhaven is the ninth of the original eleven partial systems completed. There are 40 active cards on main. Testing has 41 including speedway tuning. The [east Bayhaven check](../scripts/east-bayhaven.ts) covers village interiors, track clearance, sheriff dispatch, traffic and robot delivery refunds. Dirt tracks are for player driving. NPCs use the paved road network.

**Update #590.** Act 1 story missions are the eighth of the original eleven partial systems completed. There are 41 active cards on main. Testing has 42 including speedway tuning and classes. The [checkpoint check](../scripts/story-checkpoints.ts) covers party scene timing, restoring a route after a bust or a wreck, payouts, replay selection and leader handoff. The phone pins a start marker. The latest checkpoint belongs to the current session and the host. Completed chapters stay with the character.

**Update #589.** Ranching is the seventh of the original eleven partial systems completed. The separate ranch staff fix also closes, leaving 42 active cards on main. Testing has 43 including speedway tuning and classes. The [livestock check](../scripts/livestock.ts) covers both ranches, all three species, both buyers, a restart during delivery, duplicate sales, transfer and reset. The [ranch business check](../scripts/ranch-business.ts) now passes including staff professions, wages, horse sales and till collection.

**Update #588.** Conversations leave 43 active cards from the original list and 44 including the ranch staffing fix. Testing has 45 active cards including speedway tuning and classes. The [conversation check](../scripts/conversations.ts) covers seven topics, nearby listeners, private records, vacancy and ownership changes, and contacting an employee after a restart.

**Update #587.** Household migration leaves 44 original cards active, plus the ranch staffing fix. Testing has 46 active cards including speedway tuning and classes. The [migration check](../scripts/migration.ts) advances the housing, employment, district and rent systems for 30 game days per seed. Seed 1337 gained 50 residents (164 in, 114 out) and seed 1338 gained 24 (146 in, 122 out). Both retained job seekers and open positions. These runs isolate migration from births, deaths and street traffic.

**Update #586.** Coldwater breakouts leave 45 active cards from the original list and 46 including the ranch staffing fix on main. Testing has 47 including speedway tuning and classes. The [breakout check](../scripts/breakout.ts) covers puzzle solutions, failed attempts, bail, rejoining and a restart after escape.

**Update #585.** The new planned card **Fix ranch staff professions** brings the active list to 47 on main. Testing has 48 including speedway tuning and classes. It tracks the [ranch business check](../scripts/ranch-business.ts) separately from the 56 original cards. Horse boarding is complete.

**Update #584.** Horse boarding leaves 46 active cards from the original list. The stables regression covers ownership, a full barn, overnight turnout, save and reload, whistle and phone recall. The ranch staffing check below still fails on both this branch and its parent.

**Update #583.** Market shopping leaves 47 active cards from the original list. Testing has 48 with speedway tuning and classes. The market check covers all three stall types in both squares, declined sales and reconnects.

**Update #582.** Deep-winter snow leaves 48 active cards from the original list. Testing also tracks speedway tuning and classes, bringing its total to 49. Only ground depth is saved. Road snow, wetness and individual plow tracks remain transient.

**Update #581.** The original list had 49 active cards, with 50 on testing. The seasonal scenery, rendering and skating checks cover park placement, crop changes, traffic phases and rink clearances. A browser WebGL check confirmed all three signal colors at 550 m after dark and no distant glow by day. The default map used one draw call for 1,936 signal points. This is a rendering check, not a hardware frame-rate benchmark.

**Original roadmap checks.** All 52 active cards opened and 51 progress links resolved to their intended updates. A focused browser check opened the list and five detail cards at five sizes from 390×844 to 1366×768 without clipped labels. The broader menu walk stalled in character customization on desktop, so only the focused layout check is credited.

**Original review.** At the original revision, 13 of 15 focused gameplay checks passed. Run each with `node --import tsx scripts/<name>.ts`. The passing checks were `speedway`, `races`, `snow-plows`, `weather-months`, `prison`, `bail`, `market`, `missions`, `crew-story`, `character-alias`, `unit404`, `rover-orders` and `rinks`. The remaining findings rely on code, content and changelog review. This was not a complete playthrough.

| Original failing check | Original result | Recheck in #594 |
|---|---|---|
| [ranch-business](../scripts/ranch-business.ts) | At least one staff profession fell outside the expected ranch hand, stable hand or vet IDs. | Staff professions and the business checks passed. |
| [airliners](../scripts/airliners.ts) | Closest separation away from stands rounded to 38 m. The check requires more than 40 m. | Passed with 70 m closest separation on the default seed. |

## Coverage by area

| Area | Shipped | Close | Partial | Foundation | Planned | Total |
|---|---:|---:|---:|---:|---:|---:|
| Menus | 1 | 0 | 0 | 0 | 0 | 1 |
| Getting around | 7 | 0 | 0 | 0 | 0 | 7 |
| Seasons and holidays | 8 | 0 | 0 | 0 | 0 | 8 |
| The city | 10 | 0 | 0 | 0 | 0 | 10 |
| Crime and the law | 6 | 0 | 0 | 0 | 0 | 6 |
| Work and money | 8 | 0 | 0 | 0 | 0 | 8 |
| You and your phone | 4 | 0 | 0 | 0 | 0 | 4 |
| The people of Bayhaven | 4 | 0 | 0 | 0 | 0 | 4 |
| Story | 4 | 0 | 0 | 0 | 0 | 4 |
| Game modes | 1 | 0 | 0 | 1 | 2 | 4 |
| Total | 53 | 0 | 0 | 1 | 2 | 56 |

### Menus

| Original card | Stage | Evidence through #594 | Remaining work or follow-up |
|---|---|---|---|
| Joining and creating games | Shipped | 506 · `front/launch.ts` shows connection, load and entry stages. | Covered for create, join and reopen. Keep all three in UI regression tests. |

### Getting around

| Original card | Stage | Evidence through #594 | Remaining work or follow-up |
|---|---|---|---|
| Cars that take off | Shipped | 476, 692, 693 · [Saltmarsh](RAMP-692-AUDIT.md) and [Bayhaven jumps](LAUNCH-693-AUDIT.md) cover bikes, cars, trucks and the Earthshaker. | Playtest simultaneous jumps in a busy room. |
| Drive through fences | Shipped | [#689](FENCES-689-AUDIT.md) opens shared gaps at Dorsey Salvage with impact damage and falling debris. | Playtest approach speeds with two drivers. |
| Stable your horse | Shipped | 317, 424, 584 · The tack counter assigns a numbered stall to an owned horse. The same horse returns with its tack. | Ranch horses occupy free stalls overnight. Player horses take priority. |
| Gas station extras | Shipped | 673–674 · [Kiosk checkout](KIOSK-673-AUDIT.md), [fuel gauges, automatic refills and shared pump reactions](FUEL-674-AUDIT.md). | Keep the protected reserve until empty-tank recovery is agreed. |
| Fly your own plane | Shipped | 280, 305, 694, 695 · [Practice flights](TRAINER-694-AUDIT.md) and [ownership, assigned hangars and recovery](HANGAR-695-AUDIT.md). | Playtest the price and runway slot duration with two pilots. |
| Street races | Shipped | 665–666 · Phone invites, five starts, directional gates and a cash prize. | [Grid safety and traffic checks](STREET-666-AUDIT.md). |
| A speedway | Shipped | 478, 481, 517 · Three courses, multiplayer entries, AI fields, timing and payouts. | Original card covered. [Pit tuning and classes](SPEEDWAY.md) are covered by #663–664. Art remains a separate follow-up. |

### Seasons and holidays

| Original card | Stage | Evidence through #594 | Remaining work or follow-up |
|---|---|---|---|
| Snow plows | Shipped | 461, 477 · Depot crews dispatch, clear blade-width strips, improve grip and return. | Core service covered. Moving snow into visible berms and improving side-street coverage remain refinements. |
| Nicky Claus over the city | Shipped | 726 · One shared December pursuit, gift drops and two outcomes. | [Flight check](../scripts/december-flyover.ts) covers competing shots, late joins, recovery and cleanup. |
| Fireworks | Shipped | 721 · Two room-clock shows off the north pier with local sound and flash controls. | Rejoin during the finale on Low. |
| Igloos in the camps | Shipped | 687 · [Winter camps](WINTER-687-AUDIT.md) switch both tent types with snow depth and retain occupancy through thaws and police sweeps. | Check frame times on low-end hardware. |
| Snowmen in yards | Shipped | 486, 491, 581 · Yards and park lawns share the snow visibility and distance models. | Keep walks, fountains and skating rinks clear as park layouts change. |
| Snowballs | Shipped | 724 · Pack loose snow and throw at friends, traffic or passersby. | Run `snowballs` for plowed strips, harmless impacts, replies and thaw. |
| Deep-winter snow | Shipped | 387, 433, 582 · Ground snow lasts through dry winter spells, accumulates across storms and returns on reload. | Keep rain, spring thaw and independent road clearing covered by regression tests. |
| Horse-drawn sleighs | Shipped | 725 · Ranch cutters and bobsleighs use local snow under the runners and articulated benches. | [Ride check](../scripts/sleighs.ts) covers both sides, turns, hitching, thaw, dismounts and reconnects. |

### The city

| Original card | Stage | Evidence through #594 | Remaining work or follow-up |
|---|---|---|---|
| A bigger Bayhaven | Shipped | 414, 436, 453, 475, 557, 591 · Clover Bend, field tracks, tractors and sheriff patrols join the existing farms, trailers and salvage yard. | Drive east from the suburbs and check the handoff to county patrols. |
| Staying dry | Shipped | 723 · Nearby roof heights clip rain beneath overhead cover. | Run `rain-cover` and switch views at shelter edges. |
| Lightning bolts | Shipped | 592 · The server picks shared strike points, including couriers. Forked bolts precede distance-timed thunder. | Check storm visibility with reduced flashes. |
| Something at the salvage yard | Shipped | 592 · A storm can start a shared disposal job. | Visit Dorsey Salvage on foot with the job active. |
| Corn fields | Shipped | 557, 581 · Seasonal rows leave cut stalks through winter. Snow covers them and spring growth replaces them. | Working the fields yourself is tracked separately under A farm. |
| Something in the corn | Shipped | 722 · Seasonal encounter in the eastern fields. | Check multiplayer, harvest and reload with `corn-event`. |
| Traffic lights in the night haze | Shipped | 494, 581 · Signal colors stay synchronized beyond the pole cutoff at night and fade into fog. | Check the approach from both street cameras when changing draw distance. |
| Arcade cabinets, upgraded | Shipped | 727 · Paper arcs, jumps and a Sunday report. Mudline has eight courses, three vehicles and race audio. | [Cabinet checks](../scripts/arcade-upgrades.ts) cover deliveries, linked choices, all courses and score isolation. |
| The Moon and planets | Shipped | 729 · Bayhaven has lunar phases, moonlight and five moving planets. The Redrock Milky Way remains deferred. | [Night sky checks](../scripts/night-sky.ts) compare two players over a lunar cycle and after a restart. |
| Telescopes | Shipped | 730 · Four instruments share the night sky and real street view. Neighbors can report prolonged watching. | [Telescope checks](../scripts/telescopes.ts) cover rooftop placement, reconnects, home moves, storage and resale. |

### Crime and the law

| Original card | Stage | Evidence through #594 | Remaining work or follow-up |
|---|---|---|---|
| A state prison | Shipped | 408, 458, 482, 586 · Long sentences route to Coldwater. Players can post bail or solve a puzzle to escape with a felony and pursuit. | A jail timeskip is tracked separately. |
| Court dates, fines and parole | Shipped | 302, 304, 408, 675–677 · [Fines](FINES-675-AUDIT.md), [hearings and bench warrants](COURT-676-AUDIT.md), [good behavior and parole](PAROLE-677-AUDIT.md). | Playtest repeat sentences. Overdue fine warrants remain a follow-up. |
| A casino heist | Shipped | 688 · [House Money](CASINO-688-AUDIT.md) supports solo and crew play, shared objectives and one split payout. | Playtest the timer and payout with a live crew. |
| Police sweeps of the camps | Shipped | 686 · [Camp sweeps](CAMP-686-AUDIT.md) disperse residents and restore shelters over three mornings across saves. | Player intervention remains optional. |
| Street workers | Shipped | 685 · [Night shifts](NIGHT-685-AUDIT.md) use adult residents, eligible corners, local affiliations, off-screen stops and vice events. | Dedicated motel locations remain a follow-up. |
| Locked cars | Shipped | 667–668 · [Driver access](VEHICLE-667-AUDIT.md), VIN locks, two skills and a chop shop tool. | [Skill and persistence checks](VEHICLE-668-AUDIT.md). Playtest the timings in traffic. |

### Work and money

| Original card | Stage | Evidence through #594 | Remaining work or follow-up |
|---|---|---|---|
| Ranching | Shipped | 256, 277, 482, 589 · Raise cattle, sheep and chickens. Sell at auction or the packing plant. | A hired hauler delivers each batch. Check prices and growth times during playtesting. |
| Weed grow | Shipped | 220, 593, 594 · The Grow app connects placed equipment to harvests, named mixes, repeat customers, resident shifts, crew sales and rivals. | Test prices and pacing. Dedicated storefronts and visible runner journeys remain follow-ups. |
| Fishing | Shipped | 251, 274, 287, 697, 698 · [Shore catches](FISHING-697-AUDIT.md), [boats, commercial gear, warden checks and crew settlement](COMMERCIAL-698-AUDIT.md). | Playtest the offshore guidance and payouts with friends. |
| A farm | Shipped | 715, 716 · Lease wheat strips, drive implements and combines, hire hands and haul grain to competing buyers. | Check resumed passes and bids across midnight. |
| Character name changes | Shipped | 506 · Character edits retain identity. Act 1 mission 1.6 uses the remembered name. | Original card covered. Keep alias, late-save, rejoin and reset checks. |
| The Swiftbox warehouse | Shipped | 717, 718 · Shared sorting line, shift targets and motor upgrades. | Reload mid-jam and reconcile every parcel with the manifest. |
| Ships | Shipped | 719, 720 · Round trips, cargo handling and passenger service. | Rejoin offshore, finish the shift and collect once. |
| Work at the airport | Shipped | 291, 305, 678, 679, 696 · [Paid ramp jobs](RAMP-678-AUDIT.md), [staffed airport shifts](AIRPORT-679-AUDIT.md) and [charter and cargo flights](CHARTER-696-AUDIT.md). | Playtest the payouts and turn guidance. |

### You and your phone

| Original card | Stage | Evidence through #594 | Remaining work or follow-up |
|---|---|---|---|
| Shop at the market | Shipped | 314, 583 · Staffed tables sell produce, flowers, pots, bread and cheese. | Purchases use the standard inventory and payment rules. Sales end at closing time. |
| Send cash | Shipped | [O-Me audit](PAYMENT-670-AUDIT.md) covers confirmations, requests, notes and private receipts. | Playtest with two characters in the same room. |
| Swiftbox to your door | Shipped | [Phone and doorstep handoff](SWIFTBOX-671-AUDIT.md) and [counter checkout](SWIFTBOX-672-AUDIT.md). | Playtest at closing time in a busy room. |
| Walk styles | Shipped | 682 · [Nine styles](GAITS-682-AUDIT.md) preview at both paces, persist with the character and appear to other players. | — |

### The people of Bayhaven

| Original card | Stage | Evidence through #594 | Remaining work or follow-up |
|---|---|---|---|
| Talking with people | Shipped | 327, 371, 385, 390, 588 · Seven topics, a private log, employee calls and texts, and nearby replies work. | Additional deals belong to their respective systems. |
| Residents' health | Shipped | 683 · [Persistent conditions](HEALTH-683-AUDIT.md) affect appearance, private conversations and daily routines. | Treatment remains future work. |
| Commuters from out of town | Shipped | 680, 681 · [Outside hires](OUTSIDE-680-AUDIT.md) fill vacancies after local hiring. [Rush hour](REGIONAL-681-AUDIT.md) adds car, bus and train travel and purchases of vacant homes. | Intercity maps remain separate work. |
| People moving in and out | Shipped | 307, 331, 587 · New households need work and affordable housing. Prolonged hardship can drive departures. Inspections show vacancies and arrival dates. | Watch population drift in longer live games. Out-of-town commuters have a separate card. |

### Story

| Original card | Stage | Evidence through #594 | Remaining work or follow-up |
|---|---|---|---|
| Story missions | Shipped | 69, 76, 118, 590 · Act 1 has giver portraits, synchronized scenes, shared retries, rewards and phone replay. | Playtest the six missions with a crew. Cross-map travel and later acts remain separate work. |
| Garages and back yards | Shipped | [#690](GARAGES-690-AUDIT.md) and [#691](SUBURBS-691-AUDIT.md) add garage courts, gates, breakaway yards and rear doors to suitable blocks. | Playtest shared access with multiple drivers. |
| New gangs | Shipped | 684 · [Four crews](TURF-684-AUDIT.md) have distinct turf, symbols, street behavior and rivals. | New story arcs remain separate. |
| Swiftbox secrets | Shipped | 303, 378, 592 · Shared story state, courier variants, deliveries and radio rotation. | Check a late join and revisit the yard. Keep outcomes out of the menu. |

### Game modes

| Original card | Stage | Evidence through #594 | Remaining work or follow-up |
|---|---|---|---|
| Dallas, 1930 | Foundation | Parked prototype in `universes/dallas/index.ts` has a map, cars and law. | Outside Bayhaven. Ambient traffic, period content and a dedicated story remain. |
| Build a city | Planned | [City design](CITY-BUILDER.md) exists. No playable mode found. | Start with zoning, roads, budget and a walkable populated city before linked regions. |
| Life | Planned | Shared jobs, revival and jail exist separately. No dedicated Life mode found. | Create a persistent ruleset with player occupations, emergency response, licensing, courts and economy. |
| 3v3 hockey | Shipped | 728 · Six skaters, faceoffs, steals, passes, shots and timed games at winter rinks. | [Hockey checks](../scripts/hockey.ts) cover both goals, a disconnect, rematch and rental cleanup. |
