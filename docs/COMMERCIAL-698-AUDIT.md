# Branch 36 · Commercial fishing · #698

December 16, 2026 · Bayhaven · based on TlKGames main at 0dced40

## Playtest

Find **Boatyard** under Work on the map and stand outside the center of its front wall. Buy a boat and launch. The yard reserves two slips by the outer pier. Invite a friend to your crew and have them board at the pier.

| Boat | Purchase | Hold |
|---|---:|---:|
| Gull Skiff | $750 | 12 |
| Lobster Boat | $3,500 | 32 |
| Herring Quay Trawler | $9,000 | 64 |

Each player can own one boat per world. An upgrade credits the full purchase price once the boat is moored, the gear retrieved and the hold emptied. Deck gear comes with the boat.

Take the boat at least 60 m offshore, slow to 2 m/s or less and open **Fishing boat**. The hold must fit the largest possible haul from every set still out.

| Gear | Game minutes | Catch per haul | Unit price |
|---|---:|---|---:|
| Lobster pot | 30 | 2–4 lobster | $27 |
| Longline | 45 | 3–6 seatrout | $24 |
| Shrimp net | 60 | 5–10 shrimp | $19 |

Use **Refresh manifest** for current times. Choose a guide to see steering directions. Haul within 12 m and moor within 18 m of a home slip. The crew can work deck gear. Only the skipper can drive and moor. The yard can recall an empty boat. A skipper disconnect returns the hull and passengers to the pier while cargo and set gear stay with the title.

At the Boatyard, request warden inspection. Each new haul invalidates the previous clearance. At the Fish Market stalls, choose **Commercial landing** between 4 AM and 8 AM. Each lot pays the skipper and crew aboard at haul time equally, with odd dollars going to the skipper. Offline crew collect when they rejoin that world.

## Re-audit

- On seed 1337, all three hulls launched afloat and covered 42 m under simulated propulsion from the home slip without a static collision. Two simultaneous launches used distinct slips. A third was blocked. Tests covered guest access, helm ownership, protected water, premature and distant hauling, duplicate gear and hold capacity.
- The room test saved three sets, advanced 30 game days and recovered them once. It restarted again with cargo, rejected missing clearance, closed hours and stale tickets, and settled $221 as $111 and $110. Rejoining twice paid no extra. A second sale preserved a returning hand’s share after leaving the crew.
- Three sets used 307 bytes of JSON in this fixture. In one local run 500 loaded manifest requests took 7.14 ms total and the first after the time advance took 0.090 ms. These measure server command processing, including the test socket. Off-screen gear uses a saved ready time and quantity with no per-tick scan. The 30-day advance tests elapsed time, not a 30-day server soak.
- TypeScript, production build, repository audit, boats, bridge cameras, economy continuity, shore fishing, persistence, vehicle access and hangar ownership passed. Chromium exercised the menu with simulated replies, including purchase cancellation, guidance, inspection, closed market and sale confirmation. The front-end layout walk covered 55 screens at nine sizes.
- **Harbor regression resolved.** The old comparison included garage courts that came after harbor infill and compact kiosks. Rebuilding each historical layout without those later rooms restored the original index check on all ten seeds (1337–1346). The gas kiosk comparison had the same problem. Its 24 station trips passed. No game code, city generation or save data changed in this correction.

## Garage save compatibility

[Garage interiors](../scripts/garage-interiors.ts) checks all 290 garage homes across those seeds, compares the pilot layout’s room identities with the expanded layout and pins the 15 appended garage room IDs to their #697 lots and buildings. In a negative control, changing the expected room for lot 112 from 2633 to 2634 failed on seed 1337 because that room belongs to lot 117.

On seed 1337, the test loads two save fixtures, one without a layout version and one with layout 2. It verifies ownership and placed pots in the two original homes and all four expanded-layout homes, writes each save and checks it again after reopening. The independent garage block and suburban layout tests also passed. These are constructed fixtures, not a survey of player saves.

The warden operates through protected-water checks and a Boatyard inspection menu. Gear uses navigation targets and saved coordinates. There is no roaming warden or physical buoy simulation. Live multiplayer driving and balance still need a playtest.
