# Branch 05 · Bayhaven vehicle chase clearance

December 15, 2026 · C3-02 and C3-03 · Base `a9bd7cb` (Update 640)

The old chase camera eased from the walking distance of 3.2 m to 7 m for
every vehicle. In the Crown Center replay the first passenger view was
inside the bus. The semi and garbage truck filled the first frame with
bodywork. At full reach the bus still hid much of the street.

The camera now recalculates reach before the first frame of a new vehicle
or body type. It reserves the trailer's full reach through a turn. Wheel
zoom still changes distance by the same number of metres as in the compact.
The wall probe stays at street height and the camera lifts over the roof
when a wall pushes it inward. The local ceiling limits that lift.

## Open street at normal zoom

Distances are in metres on level ground, looking straight ahead. Rear
clearance is horizontal, measured from the nominal tail to the camera.
The semi includes the hitch and full trailer length.

| Vehicle | Boom length | Rear clearance | Camera height |
|---|---:|---:|---:|
| Compact | 7.00 | 4.95 | 3.26 |
| Bus | 13.28 | 7.14 | 5.29 |
| Garbage truck | 11.33 | 6.75 | 4.93 |
| Box truck | 10.68 | 6.62 | 4.81 |
| Fire engine | 11.45 | 6.62 | 4.66 |
| Detached tractor | 10.09 | 6.50 | 4.70 |
| Semi with trailer | 22.91 | 9.40 | 7.24 |

## Repeating the checks

Run `node scripts/test-all.mjs vehicle-chase camera-switch vehicle-cabins render-streaming free-aim semi`.

The [camera test](../scripts/vehicle-chase.ts) starts on foot, turns
180° on entry, then travels at 15 m/s for one second. It covers 88
definitions at 0.45×, 0.6×, 1×, 1.5× and 2.2× zoom at 30, 60 and
120 updates/s. The 1,320 cases include non-drivable definitions for
geometric screening. A nominal box can include empty space.

At normal zoom it checks the rear corner and the sightline to the road
30 m past the nose on the bus, garbage truck, box truck, fire engine and
three articulated rigs. Separate checks cover attaching and detaching
all three trailers on the same vehicle ID, an obstacle 2 m behind the
pivot, smooth wall release, a 4 m ceiling and a full high-angle orbit.

## Rendered inspection

The local Chromium replay used the westbound snapshot at Crown Center
(899.5, 781), a 3.2 m starting reach, and a 320×180 preview from software
WebGL. I substituted each vehicle definition in the same scene. The bus used
passenger mode. Each pair compares entry with an independent full-reach
frame at the same position. The moving checks above use camera geometry.

The 21 Phase 3B flags were the bus, box truck, semi, garbage truck, fire
engine, Swiftbox truck, army truck, tank, four helicopters, cruiser, metro,
tow truck, wrecker, detached semi tractor, trawler, lobster boat, fuel
bowser and plow. The compact and both pickup rigs were additional controls.
The street fixture isolates camera position. It cannot validate a boat on
water, a helicopter in flight or a multi-car train on its route. The actual
L train ride remains a separate Branch 06 check.

All 21 flagged entries had an external view on Low. The compact, bus,
box truck, semi, garbage truck and fire engine showed the vehicle and
travel lane on entry and at full reach on Low, Medium and High. With the
attached semi, festive lights cross the upper part of the image. This
test covers vehicle clearance, not occlusion by all street decorations.

The production build, typecheck, six targeted suites and `npm run test:audit`
passed. Hardware frame pacing and live multiplayer boarding were not measured.
