# Bayhaven evasive driving · Update 618

December 13, 2026 · Priority 7 from audit 611 · TlKGames main at `dd053bf`

## What the replays showed

The original audit and today's main produce different traffic on seed 1337. I replayed both builds. The new optional contact trace records both vehicles before the impulse, including speed, heading, steering, throttle, handbrake, panic timer and driving state. Damage and contact lines now use the same end-of-tick clock. Audit 611 labeled damage with the start of the tick, 1/30 second earlier.

- **Bike and compact, audit 611.** The compact stopped. At 144.07 s the bike's two-second timer expired while it was still approaching. Its route pointed back behind it. The rider went to full throttle and full left steering with zero panic. At 144.33 s bike 1048 hit compact 894 at 8.64 m/s. They struck again at 145.97 s. A separate trace confirmed the compact's 111.6 HP loss at 151.00 s came from the bike exploding.
- **Coupe and wagon, seed 1338.** A smaller contact with wagon 573 at 33.77 s triggered panic in coupe 709. After steering back toward its route, the coupe attempted a U-turn at 17.64 m/s. It was braking at 37.33 s but still hit stopped wagon 634 at 9.47 m/s. With the fix, the coupe was moving at 4.79 m/s at that instant and cleared the wagon. The earlier low-speed contact with 573 remains.
- **Two sedans, update 617.** On the parent branch, sedan 1043 swung into parked sedan 957 at 11.37 m/s at 152.43 s. The driver was calm. The planned lane was clear, but the outside of the turning circle was occupied.

## Changes

An active pass can continue beyond the timer while the driver makes forward progress close to the stopped vehicle. A stale maneuver cannot restart after another controller takes over. Drivers in panic retain their higher open-road speed but obey pedestrian clearance, normal bend limits and a speed limit based on the actual steering target. Drivers check the outside of wide reversals for stationary cars and hold the lower speed until aligned. A driver yielding to an opposing turn checks both projected arcs half a second ahead.

## Re-audit method

Four stationary observers, deterministic simulation at 30 Hz, unchanged vehicle cap of 140 and unchanged damage rules. A hit counts one AI-driven vehicle losing more than 15 HP in one tick. A crash can count twice. Stopped share is the rounded average of 15-second samples of drivers stopped over 12 seconds. The cluster radius is 14 m. The longest head-on stop measures the standoff state.

| Seed | Seconds | Build | Hits | Stopped share | Peak cluster | Longest head-on stop |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| 1337 | 180 | 611 | 3 | 7% | 5 | 24.50 s |
| 1337 | 180 | 617 | 1 | 5% | 4 | 11.43 s |
| 1337 | 180 | 618 | 0 | 6% | 4 | 15.63 s |
| 1338 | 90 | 617 | 2 | 2% | 4 | 13.57 s |
| 1338 | 90 | 618 | 0 | 2% | 4 | 13.57 s |
| 1339 | 90 | 617 | 0 | 1% | 3 | 0 s |
| 1339 | 90 | 618 | 0 | 1% | 3 | 0 s |

**Zero hits above the threshold across all three replays.** Lesser contacts still occur. Seed 1337 had a one percentage point increase in stopped share and a 4.20-second longer worst standoff compared with 617. Its peak cluster stayed at four vehicles. These short deterministic runs do not establish a citywide congestion improvement.

I extended 1338 to 180 seconds. There were zero qualifying hits, a 6% stopped share, a peak cluster of four and a 13.57-second longest standoff. In an intermediate build an old dodge restarted after a negotiated standoff, trapping the coupe at the junction. The final run released it. Later in that run, wagon 634 slowed to 3.95 m/s during a U-turn at 73.00 s, passed SUV 736 and retained all 350 HP through the turn.

On 1337, an intermediate build caught a late conflict between sedan 720 and wagon 1089. Both were turning and the existing head-on test detected them too late. The projection check brought the wagon's speed at 174.70 s from 8.16 to 3.98 m/s and prevented the impact.

## Verification

The full replay can take different routes after the first changed decision. To isolate the reported cases, I also ran temporary comparisons that retained the original simulation until 141 s on build 611 for the bike and 150 s on build 617 for the sedan, then enabled the revised driving checks. The bike handed back at 145.57 s instead of 144.07 s and cleared the compact without contact. The sedan slowed to 3.96 m/s at 152.40 s and missed the parked car. Neither comparison uses time gates in shipped code.

The unchanged junction 252 test passed 4,920 checks. The hatchback backed up 2.58 m. The pickup cleared at 24.70 s, the hatchback at 28.20 s and the minivan at 32.83 s. All tracked followers cleared. The new head-on test failed on the parent build and passed after the fix. It covers a stopped opponent, interrupted steering, clear-road acceleration, panic braking and releasing the wide-turn speed limit.

```sh
node --import tsx scripts/traffic.ts 180 --deterministic --seed=1337 --contacts --watch=720,1089
node --import tsx scripts/traffic.ts 90 --deterministic --seed=1338 --contacts --watch=634,709
node --import tsx scripts/traffic.ts 90 --deterministic --seed=1339 --contacts
node --import tsx scripts/traffic.ts 180 --deterministic --seed=1338 --contacts --watch=634,709
node --import tsx scripts/junction-queue.ts
node scripts/test-all.mjs --jobs 2 head-on-queue npc-driving heavy-tow collision-chain determinism
npm run typecheck
npm run test:audit
npm run build
```
