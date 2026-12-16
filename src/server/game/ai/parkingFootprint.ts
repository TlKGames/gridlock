import { GARAGE_CLEARANCE } from '../../../shared/world/garageBlock';
import { vehicle } from '../../../shared/packs';
import { fitsFlatbed } from '../../../shared/sim/wheelLift';
import { impoundAt } from '../../../shared/world/impound';
import { hitchOffset } from '../../../shared/sim/physics';
import { CURB_BAY_LENGTH, PARK_W } from '../../../shared/world/cityTypes';
import { BAY_DEPTH, BAY_WIDTH } from '../../../shared/world/parkingLayout';
import { restrictedCurb } from '../../../shared/world/driveway';
import type { VehicleSpec } from '../../../shared/packs/types';
import type { World } from '../world';

// Parking streets include a 0.2 m outer margin beyond the marked strip.
export const pairedCurbWidth = PARK_W + 0.2;

export function parkedLength(spec: VehicleSpec) {
  return spec.trailer ? Math.max(spec.length, spec.length/2+hitchOffset(spec)+spec.trailer.length) : spec.length;
}

export function needsMultiple(spec: VehicleSpec, curb: boolean) {
  return parkedLength(spec) > (curb ? CURB_BAY_LENGTH : BAY_DEPTH) ||
    Math.max(spec.width,spec.trailer?.width ?? 0) > (curb ? PARK_W : BAY_WIDTH);
}


// The angle search is purely geometric. Cache both outcomes (including no fit)
// by dimensions, never by bay: claims and restrictions are checked every time.
const shapes = new Map<string, ReturnType<typeof layout>>();
function shapeFor(spec: VehicleSpec, curb: boolean) {
  const key = parkedLength(spec) + '/' + Math.max(spec.width, spec.trailer?.width ?? 0) + '/' + curb;
  if (!shapes.has(key)) shapes.set(key, layout(spec, curb));
  return shapes.get(key);
}

function layout(spec: VehicleSpec, curb: boolean) {
  const length = parkedLength(spec), width = Math.max(spec.width,spec.trailer?.width ?? 0);
  if (curb) {
    if (width > pairedCurbWidth) return;
    return { count: Math.max(2,Math.ceil(length/CURB_BAY_LENGTH)), yaw: 0 };
  }
  // Search the parked heading that consumes the fewest stalls without
  // overhanging the aisle. Prefer a straight cross-row alignment in a tie.
  let best;
  for (let degrees=90; degrees>=0; degrees--) {
    const yaw=degrees*Math.PI/180, c=Math.cos(yaw), s=Math.sin(yaw);
    if (length*c+width*s > BAY_DEPTH) continue;
    const count=Math.max(2,Math.ceil((length*s+width*c)/BAY_WIDTH));
    if (!best || count<best.count) best={count,yaw};
  }
  return best;
}

export function parkingFootprint(w: World, spec: VehicleSpec, index: number) {
  const spot = w.city.parking[index];
  if (!spot || (spot.garage && (spec.height > GARAGE_CLEARANCE || spec.trailer))) return;
  const curb = spot.lot === undefined;
  const yard = impoundAt(w.city, spot.lot);
  if (yard) {
    if (!yard.bays.includes(index)) return;
    if (yard.longBays.length) {
      const bay = yard.longBays.find(b => b.spaces[0] === index);
      if (!bay || spec.trailer || fitsFlatbed(spec, vehicle('towtruck')) ||
          parkedLength(spec) > (bay.length ?? bay.spaces.length*BAY_WIDTH) || spec.width > (bay.width ?? BAY_DEPTH)) return;
      return {...spot, ...bay.pose, index, spaces: bay.spaces};
    }
    if (!fitsFlatbed(spec, vehicle('towtruck'))) return;
  }
  const spaces = [index];
  if (!needsMultiple(spec,curb)) return {...spot,index,spaces};
  const shape = shapeFor(spec,curb);
  if (!shape) return;
  const c = Math.cos(spot.angle), s = Math.sin(spot.angle);
  const dx = curb ? CURB_BAY_LENGTH*c : -BAY_WIDTH*s;
  const dy = curb ? CURB_BAY_LENGTH*s : BAY_WIDTH*c;
  for (let n=1; n<shape.count; n++) {
    const i=w.registry.adjacentParkingIndex(spot.x+n*dx,spot.y+n*dy);
    if (i === undefined) return;
    const next=w.city.parking[i];
    if (next.lot !== spot.lot || next.angle !== spot.angle) return;
    spaces.push(i);
  }
  const outward = curb ? Math.max(0,Math.max(spec.width,spec.trailer?.width ?? 0)-PARK_W)/2 : 0;
  const cx=spot.x+dx*(shape.count-1)/2-s*outward, cy=spot.y+dy*(shape.count-1)/2+c*outward;
  if (curb && restrictedCurb(w.map,cx,cy,shape.count*CURB_BAY_LENGTH)) return;
  const angle=spot.angle+shape.yaw;
  // Vehicle positions track the tractor center. Center the entire rig in the run.
  const offset=(parkedLength(spec)-spec.length)/2;
  return {...spot,x:cx+offset*Math.cos(angle),y:cy+offset*Math.sin(angle),angle,index,spaces};
}
