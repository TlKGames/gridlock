# Branch 24 · Camp sweeps under the L

December 16, 2026 · Bayhaven · Update #686 · Based on TlKGames/gridlock main at `d5abcd8`

## What to look for

At 9 AM every seven game days, police clear one occupied camp. The first sweep is seven game days after a new game begins or an older save first loads with this update. The game rotates through occupied camps in map order. If every camp is empty, it tries again the next morning.

Nearby players can see an officer at the alley entrance during the first 30 game minutes if there is space under the pedestrian cap and the entrance is clear. Residents leave by the camp paths. Loose gear, litter and the barrel stay in place. The event runs even if nobody is watching. It adds no special wanted level, district mood or intervention rules.

Shelters return in three stages at 9 AM on the following mornings. A resident can return on their normal schedule once their own shelter is back. A resident who finds housing keeps the new home.

## Re-audit

The [room test](../scripts/camp-recovery.ts) uses Bayhaven seed 1337 and advances the game clock directly. Run it with `node scripts/test-all.mjs camp-recovery`.

| Check | Result |
|---|---|
| Before and during a sweep | No early clearance at 8:59. Repeated updates at 9 produced one clearance message and one local officer. The officer left the post at 9:30. |
| Save while dispersed | A fresh room received the cleared state on join. Resident and household IDs matched. Cleared shelters had no solid collision, sleeping position or available vacancy. |
| Move and reload | A resident took a real housing listing during dispersal. After saving partway through rebuilding and reopening, the resident kept the new address. |
| Three mornings | Available units and returning residents together accounted for every rebuilt spot exactly once. The vacated unit reopened. The original solid footprints returned. |
| Rotation and missed dates | The next sweep selected another occupied site. Changing the displayed calendar had no effect. A long jump with no eligible camp initially left a stale clearance. The fix restores the site and retries the next morning. |
| Older saves | A census without a sweep schedule gets seven days before its first event. No change to the save version. |

The [schedule](../src/server/game/campRecovery.ts) stores the next date, previous lot and active sweep date in the census. It never stores a list of residents to recreate. [Camp life](../src/server/game/campLife.ts) uses current household assignments for returns and vacancies. The server sends the current lot and rebuilt count on join and on changes.

## Additional verification

- TypeScript, production build and core, socket and lobby audits.
- Regression suites for camps, street residents, migration, housing, persistence, NPC life, resident indexes, determinism, off-tick saves, backup saves and district shifts.
- Headless Chromium with the actual camp renderer and client collision world. At the first site, clearing hid 36 loaded model parts or eight fallback boxes. A partial rebuild restored some of each. Full recovery restored every original instance transform and the tested collision footprint.
- Front-end labels fit on 74 screens at each of nine viewport sizes.

The browser check inspected scene instances and collision. A live two-player visual playtest remains unverified. To repeat that check, have one player watch the alley across 9 AM and another join after the sweep. Compare shelter visibility and walk through a cleared tent footprint. Revisit after each of the next three mornings.
