# Bayhaven re-audit · Update 610

December 13, 2026 · Priorities 6–8 from the 605 audit · Base TlKGames/gridlock main at `e0a3efd` · Node 24.24.0

## 6 · Farm homes

On seeds 1337–1346, 97 of 14,329 home and apartment entrances had pins more than 3 m away on the base revision. The same sweep found **zero** after the fix. The generic lookup kept the last entrance on a lot, which could be the workshop. Housing now selects the house or apartment interior. Firm listings retain their existing workplace lookup.

On seed 1341, the test bought listing 3447 on lot 30 through SellOw, saved to disk and reopened the room. Buyer still owned household 3503. The listing matched the house coordinates and the saved profile pin matched them rounded to map units. The player returned **1.32 m** from the entrance, compared with 37.59 m in the original audit. The stash opened at the return point and inside the house. Other buildings on the lot could no longer open it. The workplace still pointed to the workshop.

## 7 · Mission tests

The old check could count any ended mission as a delivery. The new fixtures check mission identity, pickup, the server's final result and changes to both cash and earnings. Each scenario starts a fresh simulation to reset the vehicle ID sequence as well as random choices.

| Scenario | Observed result | Payout |
| --- | --- | ---: |
| Sitter escapes | Failed | $0 |
| Dropped package recovered and delivered | Passed | $3,100 |
| Unseen pickup and delivery | Passed | $3,100 |

Two deterministic chapter 1.5 runs recorded **217 m and 11 checkpoints** each. The test requires over 60 m travelled, at least four points spaced 15 m apart and no jump over 3 m in one tick. All eight parcels paid $470 total and losing the truck still failed the mission. Mission gameplay and payouts are unchanged.

## 8 · Site entrances and squares

Seed 1337 originally flagged 15 buildings. The revised check follows public access for shared sites, including their closed outbuildings. It samples the door gap from inside to outside, then searches a half-metre grid using pedestrian collision and water checks. The terminal, auction and plant connected to public streets. The race office connected to pit road, the speedway delivery arrival.

Across seeds 1337–1346, 1386, 1428 and 4242, all **51 generated public entrances** passed and **zero ordinary buildings** failed the street or alley test. Seed 1343 had no packing plant. These are static walking checks. They do not model traffic or temporary obstructions.

All **300 squares across 150 seeds** passed. Lantern Square on 1386 had zero facing lots, matching the independent frontage calculation. On 1428 all seven planned trees were present. The generator allocates trees in available lawn space and neighbouring lots can face other streets. The check now verifies the planned trees, exact facing lots, four street entrances, clear walks, seating and solids. Both seeds are in the default check. No map layout changed.

## Repeat the checks

The production build, typecheck, 10 core audit checks, 11 focused checks and separate SellOw deal replay passed. This was a focused headless re-audit. The complete game suite and hardware-dependent rendering and audio tests were outside this run.

```bash
npm run typecheck
npm run test:audit
npm run build
node scripts/test-all.mjs --jobs 2 farm-home housing stash story-1.5 citystats square sellow-rent deliveries interior-medics ranch-business speedway
node --import tsx scripts/sellow-deals.ts
node --import tsx scripts/farm-home.ts $(seq 1337 1346)
for seed in $(seq 1337 1346) 1386 1428 4242; do node --import tsx scripts/citystats.ts "$seed" || break; done
node --import tsx scripts/square.ts $(seq 1337 1486)
```
