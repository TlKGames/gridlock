# Branch 11 · Gas & Go kiosk audit · #673

December 16, 2026 · Bayhaven · Based on [main at 7b6b1b7](https://github.com/TlKGames/gridlock/commit/7b6b1b7109306d718e5214a34b01ac145625d0e8)

## What changed

On the default map, five of six stations had working counters. Delancey’s 6.07 m storefront fell below the 7 m shop cutoff. Gas & Go now uses the existing small-store checkout across the room for narrow sites. Generated kiosks have a minimum width of 4.6 m, leaving 4 m between interior walls. Other shop size requirements are unchanged.

Takeaway purchases and Swiftbox orders require the customer to be standing on foot inside the kiosk within 3.2 m of its counter. The server checks location and hours again at purchase. Stock, prices, cash-first payment, inventory and delivery use the existing shop systems. Forecourt behavior stays automatic. Fuel and pump changes remain in Branch 12.

## Re-audit

All 21 targeted suites passed across runs. TypeScript, the production build and all 10 core audit checks passed. A generation sweep found counters at all 72 stations across 12 seeds. The plain-interiors world build measured 1,584 ms during parallel testing against a 1,500 ms limit and 1,017 ms in isolation. The limit was unchanged.

- **Access and payment.** The [station test](../scripts/gas-kiosks.ts) uses walking physics at all 24 stations across seeds 1337, 606, 5 and 9, covering all four orientations. It walks from the pad to checkout, back out to the side ATM and back to the pad. Each checkout gives one coffee for $1 cash and $2 from the bank. Each ATM allows a withdrawal. The test checks midnight and midday, a temporarily closed shop, unsupported stock, an empty wallet, full inventory, driver mode, exterior attempts and a map fixture without gas services.
- **Save indexes.** Compact rooms append after country and harbour interiors. Against the parent commit, all 10,417 existing room entries across the four seeds matched by layout, building, lot, place ID and counter. ATM positions, forecourt layouts, pads and parking matched. Seeds 1337, 5 and 9 gained one room each. Seed 606 was unchanged.
- **Historical fixtures.** The first regression run flagged harbour, prison and speedway. Their older map snapshots included the newly appended kiosk. Those snapshots now omit compact rooms, preserving the original comparisons. A separate test compares the current default map directly with its pre-kiosk room sequence.
- **Browser.** Chromium exercised counter prompts, ATM prompts, driver and doorway exclusions and the Swiftbox coffee menu at 12 stations across two seeds at four viewport sizes. The front-end layout sweep passed on 83 screens at nine sizes. These were local UI checks. Payment and walking ran separately in server tests.

## Playtest

On seed 1337, park at Gas & Go in Delancey. Walk through the center door and use the counter. Buy one coffee and check that the combined balance drops by $3. Walk outside, use the side ATM and return to the car. Try a Swiftbox delivery with an eligible home. The automated routes start at the parking pad and do not simulate getting out of a car in live multiplayer traffic.
