// Isolate the three approaches from audit 620. Earlier traffic changes can
// alter later spawn IDs, so preserve their poses, velocities and route points.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Room } from '../src/server/room';
import { deterministic } from '../src/server/game/determinism';
import { vehicleIndex, pedIndex } from '../src/shared/packs';
import { spawnVehicle, spawnPed, seatPed } from '../src/server/game/factory';
import { cruise, newDrive } from '../src/server/game/ai/driving';
import type { DriveState, Vehicle } from '../src/server/game/entities';
import { stepVehicle } from '../src/shared/sim/physics';
import { obbVsObb } from '../src/shared/sim/dynamic';
import { Rng } from '../src/shared/rng';

interface Approach {
  seed: number; time: number; model: string; other: string; waiting?: string;
  start: number[]; obstacle: number[]; pts: DriveState['pts'];
}

// x, y, heading, vx, vy, angular velocity and initial steering input.
const approaches: Approach[] = [
  { seed: 1339, time: 103, model: 'bus', other: 'pickup', waiting: 'light',
    start: [679.693379,605.884476,0.098876,5.540288,0.549593,0.191624,0.117265],
    obstacle: [691.003584,614.247309,-Math.PI/2],
    pts: [{x:683.403584,y:606.140233},{x:686.331788,y:607.384720},{x:687.403584,y:609.084720},
      {x:687.403584,y:694.620393,stop:183,lanes:1,axis:'v'},{x:686.680122,y:697.570393}] },
  { seed: 1338, time: 241.7, model: 'sedan', other: 'sedan',
    start: [777.530757,900.127441,3.050737,-6.201456,0.564995,-1.486505,-1],
    obstacle: [772.225736,910.775988,1.580203],
    pts: [{x:775.276443,y:961.930568,stop:282,lanes:1,axis:'v'},
      {x:776.482215,y:968.530568},{x:779.776444,y:973.362103},{x:784.276443,y:975.130568},
      {x:856.642646,y:975.130568,stop:283,lanes:2,axis:'h'}] },
  { seed: 1339, time: 276.4, model: 'minivan', other: 'minivan', waiting: 'junction',
    start: [591.297318,892.454715,-3.308778,-10.398046,1.754783,-1.489842,-1],
    obstacle: [590.978,905.5395,-Math.PI/2],
    pts: [{x:587.642911,y:892.559847,axis:'h'},{x:594.376244,y:892.559847,axis:'h'},
      {x:627.489914,y:892.559847,stop:242,lanes:1,axis:'h'},
      {x:634.456581,y:892.559847,axis:'h'},{x:641.423248,y:892.559847,axis:'h'}] },
];
// The second minivan was still slowing for the junction. Its recorded
// northbound positions end in a full stop one tick before the collision.
const braking = [905.5395,905.3811,905.2353,905.0922,904.9517,904.8138,904.6891,904.5669,
  904.4473,904.3402,904.2356,904.1337,904.0441,903.957,903.8725,903.8008,903.7316,903.6746,
  903.62,903.5781,903.5387,903.5151,903.5009,903.5009];

const box = (v: Vehicle) => ({...v.body, hl:v.spec.length/2, hw:v.spec.width/2});
type Box = ReturnType<typeof box>;
function cornerGap(a: Box, b: Box, end: number, side: number) {
  const x = a.x + end*a.hl*Math.cos(a.angle) - side*a.hw*Math.sin(a.angle) - b.x;
  const y = a.y + end*a.hl*Math.sin(a.angle) + side*a.hw*Math.cos(a.angle) - b.y;
  return Math.hypot(Math.max(0, Math.abs(x*Math.cos(b.angle)+y*Math.sin(b.angle))-b.hl),
    Math.max(0, Math.abs(y*Math.cos(b.angle)-x*Math.sin(b.angle))-b.hw));
}

function replay(a: Approach) {
  const rng = new Rng(a.seed);
  Math.random = () => rng.next();
  const room = new Room('TRAF', a.seed);
  room.stop();
  const w = room.world;
  w.vehicles.clear(); w.peds.clear(); w.time = a.time;
  const make = (model: string, [x,y,angle]: number[]) => spawnVehicle(w,vehicleIndex(model),x,y,angle);
  const seat = (v: Vehicle) => {
    const p = spawnPed(w,pedIndex('civilian'),v.body.x,v.body.y);
    seatPed(w,p,v,0);
    p.ai!.drive = newDrive(w,v);
    return p;
  };
  const v = make(a.model,a.start), other = make(a.other,a.obstacle), p = seat(v);
  const d = p.ai!.drive!;
  d.pts = a.pts.slice();
  const [,,,vx,vy,av,steer] = a.start;
  Object.assign(v.body,{vx,vy,av});
  v.ctl.steer = steer;
  if (a.waiting) seat(other).ai!.drive!.why = a.waiting;
  other.ctl.handbrake = true;
  let first = 0, left = Infinity, right = Infinity, gap = Infinity, cleared = 0;
  const turningBack = a.model === 'minivan';
  for (let i = 0; i < 120; i++) {
    if (turningBack && i < braking.length) {
      other.body.y = braking[i];
      other.body.vy = i ? (braking[i]-braking[i-1])*30 : -4.833;
      other.ctl.handbrake = !other.body.vy;
    }
    w.rebuildHashes();
    cruise(w,v,p,1/30);
    if (!first && d.blocker === other.id) first = w.time;
    stepVehicle(v.body,v.spec,v.ctl,1/30,w.statics,true);
    if (turningBack && i+1 < braking.length) other.body.y = braking[i+1];
    w.time += 1/30;
    const body = box(v), obstacle = box(other);
    assert(!obbVsObb(body,obstacle), a.model+' contact at '+w.time);
    left = Math.min(left,cornerGap(body,obstacle,1,-1));
    right = Math.min(right,cornerGap(body,obstacle,1,1));
    // Include obstacle corners against both long sides and the tail.
    for (const side of [-1,1]) gap = Math.min(gap,left,right,cornerGap(body,obstacle,-1,side),
      cornerGap(obstacle,body,1,side),cornerGap(obstacle,body,-1,side));
    if (turningBack ? body.x > obstacle.x+10 : body.y > obstacle.y+10) {
      cleared = w.time;
      break;
    }
  }
  console.log(a.model,{ first, cleared, left, right, gap });
  assert(first && first < cleared && gap > 0);
}
const dir = mkdtempSync(join(tmpdir(),'gridlock-turn-'));
process.env.GRIDLOCK_DATA = dir;
try {
  deterministic();
  for (const a of approaches) replay(a);
} finally { rmSync(dir,{recursive:true,force:true}); }
