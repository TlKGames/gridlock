import { clamp } from '../math';
import { RULES, type VehicleSpec } from '../packs';
import { rigMass } from './launch';

// Same impact severity and panel selection on the server and the driver's
// first rendered contact. Only the server applies armor, parts and health.
export function crashDamage(impact:number, own:VehicleSpec, other:VehicleSpec) {
  return Math.max(0,impact-RULES.crashSafe)*RULES.crashDamage*
    clamp(rigMass(other)/Math.max(1,rigMass(own)),.15,4)*(other.crushes ? 4 : 1);
}

export function damageSide(s:VehicleSpec, angle:number, dx:number, dy:number) {
  const c=Math.cos(angle), sn=Math.sin(angle);
  const x=dx*c+dy*sn, y=dy*c-dx*sn;
  if (Math.abs(x)*s.width>=Math.abs(y)*s.length) return x>=0 ? 0 : 1;
  return y<0 ? 2 : 3;
}

export function dentLevel(d:number,hp:number) {
  return d>=hp*.35 ? 3 : d>=hp*.18 ? 2 : d>=hp*.06 ? 1 : 0;
}
