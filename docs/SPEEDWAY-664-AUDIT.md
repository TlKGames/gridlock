# Saltmarsh racing classes • Branch 02

Tested against TlKGames main at `4a3c44c` on December 16, 2026. The [design](SPEEDWAY.md) covers the three classes and the pit rating formula. Legacy race requests default to Open. The course board and prize rules stay shared.

## Functional review

- The [class test](../scripts/race-classes.ts) checks inclusive limits at 240 and 265, malformed requests, older clients, the race counter, a late join, all nine course and class combinations, and a Brute upgraded from 235 to 246 after entering Stock. Only the over-limit driver gets the private explanation.
- A player cannot buy an over-limit upgrade once on the grid. Circuit cars are temporary and stay out of the saved vehicle registry. A loaner cannot be tuned or sold at the chop shop. A reserved original is excluded from towing and delivery until results clear.
- The original registration and upgrades survive the loan. Returning the car never replaces another driver. Tests include stepping out, disconnecting and saving during a loan.
- The [full room race](../scripts/races.ts) uses two simulated players and six computer drivers on the oval. Both players receive the class, results and prizes follow the existing rules, the loaners are removed, and the course board survives reopening. The field check also ran 20 seeds with vehicle physics, contacts and damage.
- A Chromium component check exercised the pit preview, counter selector and race HUD. The selector showed all three course names and the class limit at 1280, 844, 390 and 320 pixels wide after a narrow-screen fix. The separate front-menu walk covered nine viewport sizes. These checks used a local browser and simulated room clients. A real multiplayer internet playtest remains open.

## Reproduction

Run from the repository root with dependencies installed.

```sh
npm run typecheck
npm run build
npm run test:audit
node scripts/test-all.mjs race-classes hud-layout garage-parking garage garage-looks garage-tires garage-performance speedway races race-traffic race-field economy-speedway stolen-vehicles npc-tow heavy-tow persistence save-off-tick --jobs 3
node --expose-gc --import tsx scripts/performance.ts 2 busy
node --expose-gc --import tsx scripts/performance.ts 3 busy
```

The production build, typecheck, repository audits and 17 targeted checks passed. The two race suites passed again after adding explicit Stock and loaner removal assertions. This review did not run the entire repository test manifest.

## Server timing

Two accelerated busy-room runs per version, one two-minute and one three-minute run, simulated three observers at 30 Hz. Population settings stayed the same. The script uses seed 1337. Live entity counts varied between runs. Times below are milliseconds. The p99 column shows the highest one-minute p99. The script discards network packets before transport.

| Version | Ticks | Mean | Highest minute p99 | Worst | Above 33.33 ms |
|---|---:|---:|---:|---:|---:|
| Main | 9,000 | 5.83 | 13.58 | 82.4 | 6 |
| Branch 02 | 9,000 | 5.62 | 15.63 | 98.9 | 12 |

The busiest phase in the slowest branch tick was collisions. Other slow ticks included NPC AI and snapshots. The busy scenario starts no races. These samples do not isolate a cause for the difference. Neither version held the tick budget throughout.

### Active race timing

One additional run of each version's `scripts/races.ts` timed the full `Room.tick` and the nested `Races.update` separately with local `performance.now()` wrappers. The measurement spans signup through cleanup. Main ran the original unrestricted event. Branch 02 ran Stock. Different lap times and one run per version limit the comparison.

| Version and scope | Samples | Median | p95 | p99 | Worst | Above 33.33 ms |
|---|---:|---:|---:|---:|---:|---:|
| Main room | 7,655 | 1.63 | 4.78 | 7.94 | 231.80 | 17 |
| Main race update | 7,655 | 0.066 | 0.161 | 0.335 | 46.70 | 1 |
| Branch 02 room | 7,690 | 1.58 | 4.63 | 5.79 | 119.00 | 6 |
| Branch 02 race update | 7,690 | 0.058 | 0.158 | 0.299 | 4.02 | 0 |

The race update alone never exceeded 4.02 ms in the branch run. Six full room ticks still missed budget. These measurements cannot establish a general performance improvement or predict live network behavior.

## Playtest before merge

1. Use an unmodified Brute and start Stock at the Saltmarsh office. Sit in the car when the grid forms. Confirm the car stays yours.
2. Enter Stock again and install Stage 1 in the amber bays during signup. Check the preview changes from Stock 235 to Sport 246. Stay in the car. Expect a loaner with an explanation when the grid forms.
3. Stay in the loaner until the 12-second results period ends. Check the original car, its modifications and the amount charged. Try the upgraded car in Sport and verify it qualifies.
