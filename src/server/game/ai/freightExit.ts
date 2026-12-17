// Back a reunited rig out of an inward-facing bay. Plan the rear axle first.
// Its tangent determines the trailer heading, and the kingpin's tangent
// determines the tractor heading. Both swept bodies must clear the driveway.
import { angleDiff } from '../../../shared/math';
import { hitchOffset } from '../../../shared/sim/physics';
import { heavyImpound } from '../../../shared/world/impound';
import type { Vehicle } from '../entities';
import type { World } from '../world';
import { obbVsCircle } from '../../../shared/world/collision';
import { parkingFits, vehicleBoxes } from './parking';
import { publishSweep } from './manoeuvres';
import type { Obb } from '../../../shared/sim/dynamic';
import { laneOf } from './route';
import { holdWrecker } from './wreckerManoeuvre';
import { offset, type Pose } from './wheelLift';

interface Step extends Pose { trailer: number }
const exits = new WeakMap<Vehicle,{steps:Step[]; index:number; sweep:Obb[]}>();

export function beginFreightExit(w: World, cab: Vehicle) {
  const yard = heavyImpound(w.city)!, spec = cab.spec, length = spec.trailer!.length;
  const road = w.map.nearestSegment(yard.x,yard.y).seg;
  const pinStart = {...offset(cab.body,-hitchOffset(spec)), angle:cab.trailer};
  const axle = offset(pinStart,-0.85*length);
  // Finish in the near travel lane, facing the direction of traffic.
  const lane = laneOf(w,road,(road.axis === 'h' ? -yard.fy : yard.fx)>0 ? 1 : -1,road.lanes-1);
  const distance = (lane.sx-axle.x)*yard.fx+(lane.sy-axle.y)*yard.fy;
  const turn = angleDiff(axle.angle,Math.atan2(lane.hy,lane.hx));
  const steps:Step[] = [];
  let x=axle.x, y=axle.y, angle=axle.angle;
  let pin=offset(axle,0.85*length);
  const step = (yaw:number, d:number) => {
    const mid=angle+angleDiff(angle,yaw)/2;
    x-=d*Math.cos(mid); y-=d*Math.sin(mid); angle=yaw;
    const next=offset({x,y,angle},0.85*length);
    const cabYaw=Math.atan2(pin.y-next.y,pin.x-next.x);
    steps.push({...offset({...next,angle:cabYaw},hitchOffset(spec)),trailer:angle});
    pin=next;
  };
  // Ease into and out of the turn so the fifth wheel never snaps sideways.
  const count=160;
  const yaw=(t:number)=>axle.angle+turn*t*t*(3-2*t);
  let projection=0;
  for(let i=1;i<=count;i++) projection+=Math.cos(yaw((i-0.5)/count)-axle.angle)/count;
  const run=Math.min(10,Math.max(4,distance-1));
  const straight=Math.max(0,distance-run);
  const straightSteps = Math.ceil(straight/0.12);
  for (let i=0; i<straightSteps; i++) step(axle.angle,straight/straightSteps);
  for(let i=1;i<=count;i++) step(yaw(i/count),run/(projection*count));
  // Once the axle is in the lane and straight, the entire rig is already
  // outside. Backing another rig length would push the tail into the junction.
  step(yaw(1),0.12);
  // Share the swept footprint with approaching drivers. Pad the samples
  // between poses. Exact collision checks still run on every movement tick.
  const sweep: Obb[] = [];
  for (let i=steps.length-1; i>=0; i-=10) {
    const pose = steps[i];
    for (const box of vehicleBoxes(spec,pose,pose.trailer)) {
      sweep.push({...box, hl:box.hl+0.7, hw:box.hw+0.7});
    }
  }
  exits.set(cab,{steps,index:0,sweep});
  publishSweep(w,cab,sweep,true);
}

export function reverseFreightExit(w: World, cab: Vehicle, dt: number): boolean {
  const exit=exits.get(cab);
  if (!exit) return false;
  publishSweep(w,cab,exit.sweep,true);
  holdWrecker(cab);
  const target=exit.steps[exit.index], current=cab.body;
  const yaw=angleDiff(current.angle,target.angle), hitchYaw=angleDiff(cab.trailer,target.trailer);
  const distance=Math.max(Math.hypot(target.x-current.x,target.y-current.y),Math.abs(yaw)*3,Math.abs(hitchYaw)*4);
  const t=Math.min(1,1.7*dt/Math.max(0.001,distance));
  const next={x:current.x+(target.x-current.x)*t,y:current.y+(target.y-current.y)*t,angle:current.angle+yaw*t};
  const trailer=cab.trailer+hitchYaw*t;
  if (!parkingFits(w,cab.spec,next,cab,undefined,false,trailer)) return true;
  for (const box of vehicleBoxes(cab.spec,next,trailer)) {
    let occupied = false;
    w.pedsNear(box.x,box.y,box.hl+1,p => {
      if (!p.vehicle && !p.dead && obbVsCircle(box.x,box.y,Math.cos(box.angle),Math.sin(box.angle),
        box.hl,box.hw,{x:p.body.x,y:p.body.y,r:0.4})) occupied = true;
    });
    if (occupied) return true;
  }
  cab.recoveryPose=next; cab.plannedTrailer=trailer;
  if(t===1 && ++exit.index===exit.steps.length) exits.delete(cab);
  return true;
}
