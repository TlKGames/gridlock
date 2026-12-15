# Branch 06 · Bayhaven L train camera

December 15, 2026 · C3B-01 · Base `b81a409` (Update 641)

## What changed

On the Update 641 replay the chase camera was already outside the occupied
car. Behind the middle car the neighboring roof still filled the lower view.
The cars keep their orientation when the other end takes the lead, so the
camera looked backward on the return journey. In first person the next car's
end door dominated the forward view.

The L now uses a roof-height pivot and a steeper chase angle. At normal
zoom the eye is about 12.9 m above the deck, up from 6.6 m. The obstruction
check runs above the elevated deck. A blocked camera rises around the car
at the same distance. Direction follows motion along the car axis, holds
through station stops and turns at a bounded rate when the train reverses.

Passenger viewpoints use four pairs of seats in the central window band.
The previous bus layout put the first rider beside the sliding door, below
the sill. The initial look is toward the window on the rider's side.
The player can still turn their head.

## Repeatable checks

Run `node scripts/test-all.mjs train-chase npc-rail vehicle-chase camera-switch vehicle-cabins render-streaming free-aim`.
Run `GRIDLOCK_STORE=memory node --import tsx scripts/trains.ts` for the
room-level boarding and exit test, and `node --import tsx scripts/minimap-facing.ts`
for minimap orientation.

The [round-trip test](../scripts/train-chase.ts) advances the train system
at 30 updates/s through all seven stations and back. One rider boards by
the station entrance. The fixture seats the second rider directly in the
middle car. It checks both cameras, the marker at the center car, one
fellow passenger per rider, deck and street fade values, and both exits.
Bayhaven has a straight railway. A synthetic bend crosses the angle wrap
at 30, 60 and 120 updates/s. A simulated wall tests the upward fallback
at minimum and maximum zoom.

## Re-audit results

The production build, typecheck, audit suite and seven targeted suites
passed. The separate room test boarded at Midtown and exited at Market
Street North. The minimap orientation check passed.

For the visual check I replayed snapshots from the round-trip fixture
in Chromium using software WebGL. I supplied the recorded passenger
velocity for isolated frames and inspected settled poses. The continuous
camera test above checks the turn itself. Of 24 final previews, 20 on
Low cover street, boarding, travel, return and exit across chase,
first person and overhead. Medium and High each repeat outbound
middle-car and inbound end-car chase.

The adjacent roof stays below the view toward the occupied car, the
window view shows the platform and passing buildings, and the street
cutaway returns on exit. These checks do not measure hardware frame
pacing or behavior on a live multiplayer server.
