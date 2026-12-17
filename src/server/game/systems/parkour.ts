import { depthAt, SWIM_DEPTH } from '../../../shared/world/bathymetry';
// The jump button on foot (shared/sim/parkour.ts plans and runs each move): a jump, a climb, a vault,
// a slide across a car's hood, a drop off whatever you stand on; guarding with a melee weapon, a
// dodge (combat/meleeGuard.ts). Started on a press, run to the end
// with no steering; a knock or a blow ends it where you are. Everyone sees it from FX.Move (who, what,
// the path: client game/moves.ts); your own client predicts it the same way and follows YouState.mv.
import { FX } from '../../../shared/protocol';
import type { Obb } from '../../../shared/sim/dynamic';
import { MOVE, moveWire, planPress, stepMove } from '../../../shared/sim/parkour';
import { ROOF_MIN } from '../../../shared/sim/roofWalk';
import type { Ped } from '../entities';
import type { World } from '../world';

/** Vehicles this near (m) are looked at for a hood to slide across. */
const CARS_NEAR = 7;
/** Held down, the button doesn't go again: each move wants its own press. */
const held = new WeakSet<Ped>();

export { moveWire } from '../../../shared/sim/parkour';

/** Each tick on foot: on with a move, or into one on a press of jump. True while one is under way
 *  (the walk's left alone this tick). (mx, my): where they mean to go; `aim`: the way they face. */
export function footMove(w: World, p: Ped, jump: boolean, mx: number, my: number, aim: number, dt: number, dodge = false): boolean {
  if (!jump) held.delete(p);
  if (!p.move) {
    if (!jump || held.has(p) || p.down > 0 || p.dead || (p.body.alt<=.3 && depthAt(w.map,p.body.x,p.body.y)>=SWIM_DEPTH)) return false;
    held.add(p);
    start(w, p, mx, my, aim, dodge);
  }
  const m = p.move!;
  if (p.down > 0 || p.dead) { endMove(w, p); return false; }
  const done = stepMove(p.body, m, dt, w.statics, !p.player);
  p.jumpT = done ? 0 : m.dur - m.t; // (in the air: cars pass under, systems/contacts.ts)
  if (done) p.move = null;
  return true;
}

/** Plans the move the press makes and tells everyone. */
function start(w: World, p: Ped, mx: number, my: number, aim: number, dodge: boolean): void {
  const cars: Obb[] = [];
  for (const v of w.vehicles.values()) {
    if (Math.abs(v.body.x - p.body.x) > CARS_NEAR || Math.abs(v.body.y - p.body.y) > CARS_NEAR || v.body.alt > 1) continue;
    cars.push({ x: v.body.x, y: v.body.y, angle: v.body.angle, hl: v.spec.length / 2, hw: v.spec.width / 2, vx: v.body.vx, vy: v.body.vy, h: v.spec.height });
  }
  const next = planPress(w.statics, p.body, mx, my, aim, (x, y) => w.map.isWater(x, y), cars, dodge);
  p.move = next;
  w.emit(FX.Move, p.id, ...moveWire(next));
}

/** Ends a move where it's got to (knocked down, killed, put in a car): back on the ground, or on
 *  what's under them. */
export function endMove(w: World, p: Ped): void {
  const m = p.move;
  if (!m) return;
  p.move = null;
  p.jumpT = 0;
  if (m.k !== MOVE.jump && m.k !== MOVE.dodge) {
    const f = w.statics.floorAt(p.body.x, p.body.y, 0.35);
    p.body.alt = f > ROOF_MIN ? f : 0;
  }
  w.emit(FX.Move, p.id, 0);
}
