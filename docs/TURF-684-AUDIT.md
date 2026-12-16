# Bayhaven factions · Branch 22 · #684

December 16, 2026 · Based on TlKGames/gridlock main at `77dcc50`

## Where to playtest

Compare seeds 1337 and 1338 with the same character. Look for matching map stripes, wall tags and street groups. Use a phone on each crew’s turf and check the contact list after reconnecting.

| Faction | Mark | Seed 1337 | Seed 1338 | Street behavior |
|---|---|---|---|---|
| Los Reyes | Green wheel | San Isidro | San Isidro | Pairs or trios, usually moving, favor lowriders |
| Sixty Block Kings | Red crown | The Pits and Ashgrove | The Pits and Ashgrove | Groups of three or four gather on corners and favor muscle cars |
| Vescari family | Gold diamond | Crown Center and Pier Nine | Exchange Row and Saltmarsh Docks | Usually wait alone or in pairs |
| Bayhaven Heritage Society | Gray dented mailbox | Larchmont | Millbrook | Pairs usually stay put |

The Society is hostile to all three crews. It offers no contract work, respect track or back-room invitations. The other crews retain the saved IDs and order `v22`, `d9`, `oro7`. Existing callers remain available, with revised introductions. Branch 22 adds no new scripted story arc or recorded audio.

## What changed during the audit

Seed 4242 placed a docks phone on the Speedway. That parcel crosses several grid cells and inherited Pier Nine at one corner. Turf now uses whole blocks, excluding campuses and reserved sites. Street population, map shading, tags, business checks, tables, mission targets and phones share the city’s assignment. A dedicated seeded shuffle breaks ties, and each crew gets a chance at a home district before any expansion. The lookup is cached per city.

## Results

All 17 suites passed, including the deterministic 30-second replay under CPU load. Type checking, build and audit checks passed. All 77 front-end screens fit at nine viewport sizes.

- Seeds 1337, 1338, 4242 and 7 each had six claimed districts and five phones per contract crew. Reversing the block list preserved assignments. Every phone matched the map district and turf, and every back-room game was local.
- Seed 7 had no suitable Los Reyes back room. Optional games require a fitting venue. All five Los Reyes phones remained available.
- A reduced map fixture removed the barrio, projects, downtown and midtown blocks. Each remaining crew with contracts offered a playable job by phone. With all eligible zones removed, there were no phones or turf-dependent frenzy offers. The original city was unaffected.
- A legacy character fixture retained positive and negative respect, five callers and two card contacts. The four faction-specific mission IDs still refer to their original givers.
- Local headless Chromium rendered the seed 4242 map, the four symbols and their graffiti atlases. Live multiplayer and recorded call playback were not tested.

## Repeat the automated checks

```sh
npm run typecheck
npm run test:audit
npm run build
node scripts/test-all.mjs gang-territories npc-interactions story-checkpoints determinism tables coop cell redrock map-navigation npc-life census wardrobe-fit rooms persistence npc-allies sit-down stash --jobs 3
```
