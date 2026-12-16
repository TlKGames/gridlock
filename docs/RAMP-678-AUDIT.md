# Bayhaven ramp shifts · Branch 16 · #678

December 16, 2026 · Based on TlKGames/gridlock main at `d5f0afa7`.

## Playtest

Walk near the baggage tractors on the apron or the fuel trucks at the farm when an airliner parks. Enter the marked vehicle within 30 seconds. Follow the marker for that flight and stop until the timer finishes. Moving away resets progress.

| Vehicle | Stop location | Continuous stop | Pay |
|---|---|---:|---:|
| Baggage tractor | Within 2.5 m of the rear hold marker | 3 seconds | $75 |
| Fuel truck | Within 4 m of the wing marker | 6 seconds | $150 |

These are initial tuning values. A stand reserves each vehicle for one driver. The server checks the aircraft, vehicle, driver, position, speed and remaining time. It removes the assignment before crediting earnings and requesting a save. The driver exits automatically. A crew member takes over unpaid work after an early exit, disconnect or timeout. A withdrawn flight cancels its offers.

Delivery closes at most 65 seconds after parking for bags and 95 seconds for fuel. Earlier cutoffs reserve 40 and 75 seconds respectively for recovery. Bayhaven crew trucks travel at up to 12 m/s to allow for the claim window. An abandoned fuel run uses an eight-second crew fill. Unclaimed runs keep the normal 40-second fill.

## Re-audit

The [ramp test](../scripts/ramp-jobs.ts) exercises two drivers, competing access, the wrong aircraft, interrupted stops, single payouts, exit, timeout, disconnect, a withdrawn aircraft, stand reuse, steady crew vehicle count and arrivals after midnight. A second check runs 240 simulation ticks after entry in a multiplayer room with the initial story guide. Automated tests place vehicles at the delivery points. Driving both routes by hand remains a playtest.

The welcome guide initially blocked claims in the full room. Offers now temporarily replace the guide while active missions keep priority. The crew also starts its return route only once during closeout, and the arrival clock now tracks the game day across midnight.

### First two departures on the default seed

Elapsed seconds from room start. The control room uses the same timetable and lets all offers expire. Player-run pushbacks were sampled once per second.

| Stand | Scheduled | Crew clear by schedule | Player run, pushback observed by | AI-only pushback |
|---|---:|---|---:|---:|
| 1 | 155.3 | Yes | 159.0 | 176.2 |
| 3 | 235.6 | Yes | 271.0 | 288.9 |

Player work added no delay in this comparison. Neither plane pushed at the exact scheduled second. The tug has to hook up, and stand 3 waited for taxi traffic. The test checks that crews clear on time and that pushback is no later than the control within sampling tolerance. It does not guarantee an exact departure time under traffic.

### Local verification

- TypeScript, production build and the repository audit passed.
- 15 targeted suites passed, including airliners, service shifts, payroll, access, saves, snapshots and cooperative play.
- The production menu check passed on 78 screens at each of nine viewport sizes.
- Chromium checked the job panel at 1280×800, 390×844, 844×390 and 320×568, including guide restoration and active mission priority.

Airport staffing and flyable charter and cargo jobs remain separate roadmap items.
