# Branch 07 · Bayhaven boat views under road bridges

December 15, 2026 · C3B-02 · Base `6eaa995` (Update 643)

## Reproduction and fix

In a speedboat heading east at y = 1271, compare x = 944, 953.5, 964,
975.5 and 984. At 964 on Update 643 the snowy road and a sedan filled the
chase view. The bridge already tracked the boat but the shared shader shut
every cutaway at street level.

The local boat now opens a corridor from its hull to the placed camera.
This includes side orbits and the interval when the stern is clear but
the camera still has to pass the parapet. At the helm the opening reaches
ahead to the opposite railing. Both are clipped to one bridge. From above,
the existing circular stipple remains. Leaving the boat resets the mask.

A first pass left the glass of a sedan floating in front of the boat
because the cabin renderer can replace the material. The boat view now
hides road vehicles centered inside the fully cleared part of the deck,
including their occupants. The road user's own camera keeps the deck and
traffic. Collision, AI, water, and vehicle models are unchanged.

## Repeatable checks

Run from the repository root.

```sh
node scripts/test-all.mjs --jobs 2 boat-bridge-view train-chase vehicle-chase camera-switch render-streaming vehicle-streaming seen-in-cars front-budget
node --import tsx scripts/boats.ts
node --import tsx scripts/bridge-rails.ts
```

The new check samples 152,040 chase positions on seed 1337. It uses all
seven spans, both headings, all five hulls, four orbit angles, three zooms
and 181 positions per pass. It checks the camera segment, bow and stern,
the helm view, overhead reset, and the switch back to the road. It reads
the actual shader uniforms. An optional `BRIDGE_REPLAY` output path saves
21 full snapshots for browser inspection, with two boat directions and
one sedan per bridge.

The separate simulation checks cover a moving boat under a parked car,
traffic crossing above each hull, stopping for another car, and containment
by both parapets.

## Browser re-audit

Chromium with software WebGL replayed speedboat snapshots at the midpoint
of each span, facing east and west on Low, Medium and High. All 42 samples
showed the stern and outboard with water on either side. The sedan control
on the second bridge showed the snowy deck on all three presets.

At y = 1271 the separate Low replay covered approach, bow, center, stern,
exit, side orbit, helm, overhead, and the switch to a sedan. The far parapet
cleared the forward view from the helm. A wet High replay at 10 PM sampled
12 positions from x = 951 to 984. Water highlights remained visible and
the wake emitted foam at each sample. These are sampled views, not a
hardware frame-time benchmark or a continuous multiplayer playtest.

The browser sweep used the traffic and helm fixes. The subsequent uniform
cleanup zeroed the reciprocal length for a zero offset, which had already
projected to zero. The automated sweep, all eight targeted suites,
typecheck, audit suite and production build passed with that cleanup.
