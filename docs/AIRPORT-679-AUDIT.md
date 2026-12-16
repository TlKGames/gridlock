# Airport workforce · Branch 17 · #679

December 16, 2026 · TlKGames/gridlock · Based on main at `14843939`.

## What to look for

Visit Bayhaven International around 9:59 PM. Inspect a gate agent, check the terminal's **Airport shifts** row, then compare the incoming worker after 10 PM. The night shift continues through midnight. Morning relief starts at 6 AM and afternoon relief at 2 PM. An individual worker can still be traveling to the post when a shift starts.

| Post on default Bayhaven seed 1337 | Per shift | Residents across three shifts |
|---|---:|---:|
| Screener beside each security arch | 4 | 12 |
| Agent behind each active gate desk | 5 | 15 |
| Ramp agent opposite the vehicle lane at each stand | 5 | 15 |
| Controller at the tower | 1 | 3 |
| Aircraft mechanic at each hangar | 2 | 6 |
| Total | 17 | 51 |

The terminal accounts for 42 assignments. The tower and hangars report their own staffing. These counts show filled shifts across the day. Nearby players see the staff currently working.

The tower and hangars have solid walls and no walkable interior, so their workers stand outside on the apron side. Ramp workers staff the stands. The [Branch 16](RAMP-678-AUDIT.md) vehicle simulation still handles service routes and player handoffs. Charter and cargo flying remain open for Branch 34.

## Findings and verification

- The default census went from 8,162 to 8,213 residents. The service roster placed 51 additional workers in existing households. Airport posts have their own job keys, separate from the terminal bar.
- The [roster check](../scripts/airport-roster.ts) verified clear standing positions, distinct identities, hours, building and NPC inspection, stable assignments on reload and vacancy recovery. The handoff test staged workers at the workplace to isolate shift changes from travel.
- Removing one stand removed only its gate and ramp positions. Removing the tower removed its controller. Removing the terminal floor retired all saved airport assignments and their reserved capacity. A vacant mechanic shift survived reload and the regular staffing review refilled it. The general job pool never claimed the opening.
- A simulated pre-roster save received named workers during initialization, before the first tick. This avoids repeating a citywide name rebuild for each hire during play.
- A two-player local simulation exposed a collision when a player stood on a new screener's exact spot. Staff now wait for space. In the repeat run, 16 workers appeared while the spot was blocked. After the visitor moved, all 17 distinct workers were within 0.35 m of their posts at tick 360.
- Local checks covered 15 regression suites, the airport site and terminal scripts, typechecking, the production build and the repository audit. The browser checked 79 menu screens at each of nine viewport sizes. The workforce tests ran on the server. No manual overnight playthrough or production deployment was performed.

## Repeat the core checks

```sh
node scripts/test-all.mjs airport-roster service-shifts census airliners ramp-jobs
node --import tsx scripts/airport-site.ts
node --import tsx scripts/airport-terminal.ts
```
