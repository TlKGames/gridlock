# Branch 34 · Charter and cargo flights · #696

December 16, 2026 · Bayhaven · based on TlKGames main at 0dfa1a2

## Playtest

At the gold airplane circle outside Bayhaven International, open **Flight school & hangars**. Either flight supplies a company plane and reserves the runway for up to five minutes. A private aircraft, hangar and deposit are unnecessary.

| Flight | Payload | Second checkpoint | Pay |
| --- | --- | --- | ---: |
| Coastal charter | One seated NPC passenger | Seaward side of the runway | $450 |
| Cargo circuit | Three sealed crates | Airport cargo sheds | $600 |

1. Accelerate with W and climb with Space at 52 mph. Try cruising at 56 mph and 180 feet. Pass within 170 feet horizontally of each gold map marker at 100 feet or higher.
2. Fly straight through the climb checkpoint, then turn toward the coast or depot. Follow the turn and distance cues. Leave room for a wide turn onto final before reaching the third checkpoint beyond the runway threshold.
3. Descend with Shift at 40–65 mph. If the runway is blocked, hold clear. Land straight and brake with S to a stop on the runway. Payment is automatic once the strip is clear.
4. To quit, use the action key and choose **Cancel flight**. The plane keeps moving while the menu is open. Cancellation returns the pilot to the desk without pay.

Bayhaven has one airport. Both jobs use return circuits, with the load delivered on landing. Cargo belongs to the flight and is removed with the plane. It cannot be taken into personal inventory. The payouts are initial balance values. Active contracts end on disconnect.

## Re-audit

[Flight job tests](../scripts/charter-routes.ts) on seed 1337 flew both circuits with player inputs, shared aircraft physics, server checkpoints and the room payment hook. The tests also ran two takeoffs and midair cancellations through the full room loop, including population and air traffic.

| Check | Result |
| --- | --- |
| Both routes with an empty garage | Earned $450 and $600 once each after landing. Neither aircraft entered the vehicle registry. |
| Blocked departure and return | A car prevented launch. An obstruction on return held payment until the strip cleared. |
| Route availability | Missing runway or missing cargo facilities excluded the affected route. |
| Ownership of the job | Another pilot and a stale cancellation could not release a new flight. |
| Interrupted flights | Cancellation, passenger loss, abandonment, crash, stale input, timeout and disconnect removed the job without pay. Another pilot could reuse the runway. |
| Browser checks | Chromium selected both jobs with a zero balance and rendered both company aircraft during takeoff using software WebGL. |

The 14-check regression run passed, covering scheduled flights, staffing, deliveries, payroll, trainer and hangar use, ground crew, vehicle rendering and streaming, network motion, snapshots and persistence. Type checking, the audit command and production build passed.

A live two-player flight is still useful to judge turn guidance, runway waits and payout balance under real network latency.
