# Branch 32 · Flight school · #694

December 16, 2026 · Bayhaven · based on TlKGames main at ad4c2bf8

## Play a circuit

1. Walk to the gold airplane circle outside Bayhaven International. Use the action key to borrow a Skylark. A vehicle or pedestrian on the strip or an aircraft committed to the runway will delay your start.
2. Hold W and Space to lift off at 52 mph. Release W around 56 mph. Release Space around 180 feet to level off. A and D turn the plane.
3. Turn back parallel to the runway, fly past the starting end and line up for the return. Aim for 40–65 mph. At 56 mph and 180 feet, start holding Shift about 1,150 feet before the intended touchdown point.
4. Brake with S and use the action key when stopped. Try another flight and slow below 36 mph in the air to test a stall. Accelerate to recover before hitting the ground.

Each airport reserves its own strip for up to five simulation minutes with a 30-second warning. This limit keeps a single lesson from stopping airline service indefinitely. Parked flights can prepare and taxi during the lesson. Departures wait at the hold line and new arrivals wait off-map. Recovery returns the pilot to the terminal and removes the temporary aircraft. Plane sales and hangar storage remain in Branch 33. Flying jobs follow in Branch 34.

## Re-audit

[Trainer regression](../scripts/trainer-flight.ts) uses a seeded room, real server movement and snapshots, pilot input replay and a second client's entity store. Seed 1337 uses runway 18. The observer stays outside the terminal. Fixed-wing aircraft use the 900 m airliner visibility range so the observer can track the turn over water.

| Check | Result |
| --- | --- |
| Takeoff, two 180° turns, descent, landing and braking | Stopped about 0.52 m from the centerline. An airborne return request left the pilot in control. |
| Snapshots every two ticks with three ticks of delay | 1,032 samples. Maximum pilot position error 0 m. Maximum observer position error 0.0078 m at matching server times. Heading, vertical speed and turn rate checked. |
| Landing limits | Accepted a straight 19 m/s touchdown. Rejected excessive speed, hard descent and sideways touchdown. |
| Recovery | Stall crash, lost input, disconnect aloft and timeout released the aircraft. No usable runway means no start marker. |
| Runway priority | A parked car, competing pilot and inbound airliner blocked starts. Scheduled traffic waited during the lesson and resumed after release. |

Run the focused suite with `node scripts/test-all.mjs trainer-flight airliners vehicle-streaming multiplayer-motion ramp-physics launch-surfaces netcode snapshot-sharing boat-bridge-view vehicle-chase ramp-jobs --jobs 3`.

Chromium rendered the marker and trainer with WebGL using software rendering. The model spans 10.69 m. Static collisions use the 2.2 m fuselage width, so a wingtip alone can pass through scenery. The automated network test measures state agreement at snapshot times. A live two-player flight is still needed to judge control feel, between-frame smoothness and camera visibility under variable latency.
