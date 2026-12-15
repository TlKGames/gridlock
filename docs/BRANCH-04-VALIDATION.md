# Branch 04 · Bayhaven camera switches

December 15, 2026 · C3-01 · Base `fb661ed` (Update 639) · `fix/camera-switch`

## Result

| Compact from chase to overhead | Base | Branch 04 |
|---|---:|---:|
| Switches losing the entire body box | 72/72 | 0/72 |
| West at 15 m/s, 30 updates/s | 9 frames | 0 |
| West at 15 m/s, 60 updates/s | 18 frames | 0 |
| West at 15 m/s, 120 updates/s | 36 frames | 0 |

The westbound gap lasted 0.30 simulated seconds at each rate on the base build.
The street camera kept its last target while the overhead camera followed the player.
Blending world positions and rotations separately also lost a stationary car.

During the pullback the street endpoint now follows the displayed player. The camera
blends offsets in the two views' local axes, including the overhead lead. It unwraps
the heading across south and tilts toward the ground before most of the turn toward north.
The endpoint poses, view settings and vehicle clearance rules are unchanged.

## Repeatable checks

Run `node scripts/test-all.mjs camera-switch render-streaming free-aim`.
The [camera check](../scripts/camera-switch.ts) uses the production camera classes and
the Bolt Compact dimensions. It projects eight box corners at each step. A full loss
means all corners lie outside a common clipping plane. The original matrix covers eight
headings at 0, 15 and 30 m/s, each at 30, 60 and 120 updates/s.

Additional cases cover walking and driving, reverse travel, mid-switch reversals, a
turn through south, 0.45× to 2.2× chase distances, and first-person center alignment
at 60°, 79° and 110° field of view. The four aspect ratios are 4:3, 16:10, 16:9 and 21:9.
A separate Chromium check exercised the input handler with pointer lock in first
person and chase, release in overhead, and independent wheel zoom at all four ratios.

## Visual check

Projection alone cannot detect an intervening building. A first pass kept the player
in frame but swung behind a building on the Crown Center sidewalk. The revised path
cleared the building in the same replay. I inspected 40 sampled frames across that
sidewalk and the recorded westbound drive toward Market Street. Both sequences
went from chase to overhead, returned toward chase, reversed partway and then
settled into chase. The player and compact stayed visible in the sampled frames.

Chromium used software WebGL with 100 ms simulation steps and 320×180 previews.
These checks cover framing. Real-time hardware performance remains unmeasured.
Large-vehicle clearance belongs to Branch 05.
