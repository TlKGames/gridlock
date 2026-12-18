import { riverDistance } from '../world/watershed';
import type { VehicleSpec } from '../packs';
import type { CityMap } from '../world/city';
import { seaHeight, tidal } from '../world/coastHeight';
import { depthAt, seaFloor } from '../world/bathymetry';

// Mass in kg, dimensions in metres. Approximate block coefficients for the
// empty hull. Extra load sinks the wider waterplane, not the tapered keel.
const block: Record<string, number> = {
  skiff: .32, speedboat: .34, cruiser: .48, lobster_boat: .50, trawler: .58,
};
const density = 1025;
export const displacement = (spec: VehicleSpec, kg = 0) => (spec.mass + kg) / density;
export const sinkage = (spec: VehicleSpec, kg = 0) => kg / (density * spec.length * spec.width * .68);
export const draft = (spec: VehicleSpec, kg = 0) =>
  displacement(spec) / (spec.length * spec.width * (block[spec.id] ?? .45)) + sinkage(spec, kg);

// Half lengths, half beams, fraction of unloaded draft below the waterline.
// Include the extremities so a dry gunwale sample stops a turn onto a bank.
const stations = [
  [0,0,1],[-.6,0,1],[.6,0,.92],[-1,0,.68],[1,0,.32],
  [0,1,.55],[0,-1,.55],[-1,1,.25],[-1,-1,.25],[1,1,0],[1,-1,0],
  [.55,.7,.66],[.55,-.7,.66],[-.55,.7,.75],[-.55,-.7,.75],
];
type Pose = { x:number; y:number; angle:number; payload?:number };

/** Signed minimum clearance, including the channel beneath bridge decks. */
export function clearance(map: CityMap, b: Pose, spec: VehicleSpec) {
  const z = seaHeight(map.city), s = map.shore, r = map.river;
  const cos = Math.cos(b.angle), sin = Math.sin(b.angle);
  const empty = draft(spec), extra = sinkage(spec,b.payload);
  const tide = tidal(map.city);
  let gap = Infinity;
  for (const [along,across,keel] of stations) {
    const f = along * spec.length / 2, w = across * spec.width / 2;
    const x = b.x + f*cos - w*sin, y = b.y + f*sin + w*cos;
    const sea = x<s.lo || y<s.lo || x>s.hiX || y>s.hiY;
    const river = (r && y>r.y0 && y<r.y1)||riverDistance(map.city,x,y)>-5;
    const depth = tide && (sea || river) ? z-seaFloor(map,x,y,sea?'ocean':'river') : depthAt(map,x,y);
    gap = Math.min(gap,depth-empty*keel-extra);
  }
  return gap;
}

// Once bottomed out, the bed supports the boat as the water falls away.
export function hullOffset(map: CityMap, b: Pose, spec: VehicleSpec) {
  return -sinkage(spec,b.payload) - Math.min(0,clearance(map,b,spec));
}

export function soundings(map: CityMap, b: Pose, spec: VehicleSpec) {
  const gap = clearance(map,b,spec);
  const feet = (m:number) => (m*3.28084).toFixed(1)+' ft';
  const status = gap<=0 ? 'Grounded · Lighten load or wait for water' :
    gap<.002 ? 'Grounded · Back off' : (gap<.3 ? 'Shallow · ' : '') + feet(gap)+' under keel';
  return 'Draft '+feet(draft(spec,b.payload))+' · '+status;
}
