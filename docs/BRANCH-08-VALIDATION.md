# Branch 08 · Bayhaven brake and reverse lights

December 15, 2026 · P7-01 · Base `b69287f` (Update 644)

## Reproduction and change

From a following compact at noon, the lead car's rear lamps looked the same
while coasting and braking. The observer already received both signal flags.
The client skipped light effects with headlights off and switched the entire
lamp mesh on the headlight flag alone.

Rear vertices now respond to brake and reverse independently while sharing
the existing lamp draw. When both flags arrive, the red brake lamp retains
a white reverse strip. Road glow and wet reflections follow the rear of an
articulated trailer. The headlight schedule, siren logic, driving controls
and network format are unchanged.

## Re-audit

Run `node scripts/test-all.mjs rear-lights` for the regression check.

- The observer in a two-player room received the expected compact flags at
  noon, 4:59 PM, 5 PM, 6:59 AM, 7 AM and 10 PM.
- At each time, the effects test covered 88 definitions in seven states.
  These were coast, brake, reverse, both, each single signal with a siren,
  and a wreck with both signals. All 59 definitions with rear signals
  distinguished coast, brake and reverse. The other 29 gained no signals.
- The test also checked damaged lamps, trailer positions at a 90° bend,
  lens attributes, shader reuse and material disposal.
- All 11 targeted suites passed. Type checking, the production build,
  `npm run test:audit` and the front-end budget check passed.

## Visual checks and limits

Chromium with software WebGL replayed a following driver's view in Bayhaven.
The final build produced 40 compact, police and front-view samples and 24
articulated semi samples. The time sweep used Low, forced rain and fog
used Medium, and the police and front checks used High.

At noon, the baseline compact showed zero change in peak red-minus-green
contrast between coast and brake in the rear crop. The revised compact
showed a 95-level increase and the semi showed 98 on 8-bit captures.
At 10 PM those increases were 39 and 23. Following headlights illuminate
the trailer and make the brake change subtler, particularly at low resolution.
These are sampled image differences, not a visibility threshold.

The full model sweep checked effects programmatically. The browser replay
sampled selected vehicles and fixed trailer articulation. For a hardware
playtest, follow a semi through a turn at night with headlights on, then
check simultaneous braking and reversing in daylight.
