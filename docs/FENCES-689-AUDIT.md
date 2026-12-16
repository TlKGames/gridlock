# Branch 27 · Breakaway fences · #689

December 16, 2026 · Bayhaven · Based on TlKGames/gridlock main at `91088a3`

## Where to try it

Find Dorsey Salvage in Cooper Flats. Aim at a clear stretch of chain-link away from the gate, shack and scrap piles. Try the same approach at 10 mph and 30 mph. The slower car stops. A square hit at 30 mph should send the panels and posts forward, dent the car and let it continue. Drive back through, then walk across. The section alongside the opening should still block you.

Have a second driver watch the impact. Rejoin while the gap is open and check that the panels are already down. Leave a car in the opening for three minutes, then move everyone and the car away. Return after the next repair check. Try the airport and Fort Calder to verify their perimeters still hold.

## Rules and scope

- Bayhaven seed 1337 has 63 sections across five eligible fence obstacles. Each key uses the salvage lot, side and section. All 45 unmarked fence obstacles stay solid. Other boundary types keep their existing collision rules.
- A wheeled vehicle needs at least 9 m/s (20.1 mph) perpendicular to the fence at contact. A strike removes 22% of velocity and applies 12 damage through existing wear and armor rules. An unmodified sedan loses 6 HP. Crossing a seam in one step charges once.
- The server owns collision, sends the complete list of fallen sections and their directions on changes and join, and saves the remaining delay. Clients animate fresh hits and generate debris locally. An unconfirmed local opening rolls back after one second.
- A section becomes eligible for repair after 150 simulation seconds. Checks run every five seconds and wait for observers, pedestrians, vehicles and trailers to clear. Route probes cannot break fences. Walkers reconsider cached paths when a section changes. Driving AI can use an open gap without gaining a new road or a goal to ram fences.

## Re-audit

[The regression test](../scripts/fence-runs.ts) covers low and high speeds, glancing contact, both directions, a two-section player hit, protected boundaries, an NPC crossing, late join, save recovery, delayed repair and input replay. The replay check caught a potential correction in speed when the client already saw an opening. Pending inputs now retain the drag on replay without duplicating debris.

Chromium checks inspected instance transforms for both model and fallback rendering, including arrival with a gap, fresh collapse, confirmation, rollback and scene reuse. The menu layout check visited 70 screens at each of nine viewport sizes.

The room tests use simulated clients. A live two-person driving session under real network latency remains a playtest item.
