// Bounded coordinates keep network positions, collision grids and floor strips
// stable. At the horizon the sea scrolls under the hull instead of storing miles.
import { MAP_H, MAP_W } from '../world/worldSpec';
import type { VehicleSpec } from '../packs';
import type { WaterKind } from '../world/waterways';
import type { Body } from './physics';

export const OFFSHORE_LIMIT = 410;
export const LAND_SIGHT = 200;

export function offshore(x:number,y:number) {
  const dx=x<0?x:Math.max(0,x-MAP_W), dy=y<0?y:Math.max(0,y-MAP_H);
  return Math.hypot(dx,dy);
}

// Generated rivers can continue through a land exit beyond the tile.
export function openOcean(kind:WaterKind|undefined,x:number,y:number) {
  return kind==='ocean' && offshore(x,y)>=LAND_SIGHT;
}

// Beyond sight of land normalize full cruising speed to a 15 second
// approach. Retain throttle, drift, rudder response and tangential movement.
export function sail(b:Body,spec:VehicleSpec,dt:number) {
  const d=offshore(b.x,b.y);
  const blend=Math.min(1,Math.max(0,(d-100)/100));
  const drag=.06*spec.maxSpeed/spec.accel;
  const cruise=spec.maxSpeed/(Math.sqrt(1+drag*drag)+drag);
  const step=dt*(1+blend*((OFFSHORE_LIMIT-LAND_SIGHT)/(15*cruise)-1));
  b.x+=b.vx*step;
  b.y+=b.vy*step;
  const r=offshore(b.x,b.y);
  if(r>OFFSHORE_LIMIT) {
    const cx=Math.max(0,Math.min(MAP_W,b.x)), cy=Math.max(0,Math.min(MAP_H,b.y));
    b.x=cx+(b.x-cx)*OFFSHORE_LIMIT/r;
    b.y=cy+(b.y-cy)*OFFSHORE_LIMIT/r;
  }
}

export function seaCourse(x:number,y:number) {
  if(offshore(x,y)<LAND_SIGHT)return '';
  const dx=Math.max(0,Math.min(MAP_W,x))-x,dy=Math.max(0,Math.min(MAP_H,y))-y;
  const bearing=['E','SE','S','SW','W','NW','N','NE'][(Math.round(Math.atan2(dy,dx)*4/Math.PI)+8)%8];
  return 'Open ocean · Mainland '+bearing;
}
