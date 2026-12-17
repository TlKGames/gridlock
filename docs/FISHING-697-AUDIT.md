# Branch 35 · Shore fishing · #697

December 16, 2026 · Bayhaven · based on TlKGames main at 7f05393

## Playtest

1. Leave a cell free in your pockets or worn storage. Walk to an open riverbank or the edge of a pier. Use the **Fish from shore** prompt.
2. Pick free tackle. Worms get quicker freshwater bites, shrimp work faster at sea and cut bait attracts heavier fish. The surf rod favors larger catches. Braid reduces tension at the cost of a longer wait.
3. Cast and wait for **Set hook**. You have six seconds after the bite. Reel while the line is slack and ease off when the fish runs. Net within twenty seconds of bringing it in. Closing the panel releases the line.
4. Check **Catch log** for day, length, weight and value. **Records** ranks each species by weight, then length. Yellow perch and channel catfish live in fresh water. Spotted seatrout and red drum live in salt water.
5. Rejoin the same world with the same angler. Follow the Fish market map pin to Herring Quay and approach the customer side of the stalls. Sell from 4 AM until just before 8 AM in game. The sale removes the item and preserves its record.

## Re-audit

- The room test found clear dry casting spots on seed 1337 at about (1298, 1978) and (79, 1240). It checked a map without a buyer, missed bites, movement, line breakage, invalid tackle and full storage both before casting and at netting.
- All 24 combinations of two water types, two rods, two lines and three baits landed fish by following the prompts. A 25-entry log retained the oldest catch on page five.
- A restart retained the catch and tackle. A second player could hold and return the fish without losing its tag or weight. The buyer rejected that player, the original angler without the fish, an unknown tag, a remote sale and a closed stall. A repeated sale before and after another restart left exactly one payout.
- TypeScript, production build, repository audit, market, inventory, trading, persistence and save-off-tick checks passed. Chromium exercised the fishing menu with simulated server replies. The room tests used server commands and advanced simulation time. A live multiplayer fishing trip remains untested.
- **Existing harbor issue.** The harbour test failed its legacy lot, property, building and interior index comparison on seeds 1337, 1340, 1342, 1343 and 1344. A separate checkout of unchanged main at 7f05393 failed the same assertion on exactly those seeds. This branch leaves city generation unchanged.

## Scope

The server chooses the catch and price. Each sale requires an unsold record for this angler in this world and the corresponding tagged inventory item. A world without a local buyer still supports fishing and records. Boat purchases, commercial crews and enforcement remain for Branch 36.
