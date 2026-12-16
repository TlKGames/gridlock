# Residents’ health · Branch 21 · #683

December 16, 2026 · Bayhaven · based on TlKGames/gridlock main at `b77ea98d`

## How to playtest

Talk to an adult resident, end the conversation and speak to them again. Choose **Wellbeing**. A resident may decline or have nothing to share. Keep another player nearby to check that only the person asking sees the reply. Check the journal and resident inspection afterward. Inspection may describe observable traits such as a limp or an eye patch.

Follow a resident with a limp to work, travel far enough to unload them, then return during the shift. Check their destination again after saving and reopening the room. Work and errands take priority over optional recreation.

## Implementation and limits

Bayhaven defines 24 conditions. The game stores up to three condition and severity pairs on an affected resident. Weights are gameplay choices. Bereavement and eviction can add a condition. The game does not simulate treatment. Routine planning can change leisure duration or destination. A bad knee reduces normal walking speed by 6%, 12% or 18%, including offscreen travel.

Assignment runs at creation or migration. A census marker preserves unaffected residents across reloads. Actors cache visible traits when bound. No citywide per-frame health scan is required. Save version 22 reads versions 20 and 21. Keep a pre-upgrade save for rollback.

## Re-audit

- Seed 1337 produced 8,220 residents, 2,671 with conditions. All 24 types appeared, including 155 limps, 70 eye patches and 14 missing hands.
- The first reload comparison caught a public works driver gaining an outing after reload. Assigning health before planning the day fixed the mismatch. Both 30-day runs passed with 8,849 records on seed 1337 and 8,595 on 1338. The annual census matched across uninterrupted, sliced and shutdown saves for 8,317 records.
- A controlled test followed Kylie Hall to lot 818 with a 12% walking reduction. It checked unloading during the final walk, offscreen arrival, the full shift, shorter leisure and rebinding. Other checks covered life events, duplicate prevention, room restart and reconnect.
- Simulated peers confirmed first-contact and distance restrictions, refusal, and private delivery. The bystander, journal, inspection and routine snapshots received no private reply. Live multiplayer playtesting remains open.
- A version 21 save generated on the parent commit retained 8,220 resident identities, home and job assignments, 3,852 households, the vehicle count and the clock. Serialized JSON grew from 2,419,330 to 2,477,197 characters (2.39%). A second reload preserved the assignments. Version 20 coverage used a fixture.
- Local Chromium checks covered NPC mesh variants and 77 menu screens at nine viewport sizes. Type checking, build, audit and all 21 regression suites passed.

## Repeat the automated checks

```sh
npm run typecheck
npm run build
npm run test:audit
node scripts/test-all.mjs resident-health npc-life conversations family-life census resident-indexes annual-census migration housing persistence npc-commute npc-walking service-shifts calendar-recovery calendar-persistence rooms save-off-tick gaits foot-contact wardrobe-fit camps --jobs 3
```
