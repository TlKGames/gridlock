// Burnouts cook the tires. Hold one long enough and the rear tires pop with a bang (FX.Blowout,
// cooked), and nothing else: no fire, no harm to the car. The tire smoke thickening the longer it
// lasts is the client's (render/skids.ts), counted from the same VF.burnout flag. With the tires
// gone the car runs on its rims (VF.rims: sim/wear.ts, sparks and the grind in render/worldView.ts)
// until a mechanic puts new ones on.
import { blowout } from '../combat/parts';
import { burningOut, TYRES_BLOW_S } from '../../../shared/sim/physics';
import { onRims } from '../../../shared/sim/parts';
import { materialOf } from '../../../shared/materials';
import type { World } from '../world';

export function updateBurnouts(w: World, dt: number): void {
  for (const v of w.vehicles.values()) {
    if (v.wrecked) { v.burnT = 0; continue; }
    const b = v.body;
    const cooking = !b.stalled && b.flight === undefined && !!v.seats[0] && v.ctl.handbrake && v.ctl.throttle > 0.5 && !onRims(v.parts) &&
      burningOut(v.spec, v.ctl, Math.abs(b.vx * Math.cos(b.angle) + b.vy * Math.sin(b.angle)));
    v.burnT = cooking ? (v.burnT ?? 0) + dt : Math.max(0, (v.burnT ?? 0) - dt * 2);
    // (Rubber tires: a metal-bodied car's. A cart or a horse has none to pop.)
    if (v.burnT < TYRES_BLOW_S || !materialOf(v.spec).explodes) continue;
    // Bang: both rear tires go at once; it's on its rims from here.
    v.burnT = 0;
    v.parts.tyres[2] = 0; v.parts.tyres[3] = 0;
    blowout(w, v, 2, true); blowout(w, v, 3, true);
  }
}
