import type { City } from './world/cityTypes';
import { premisesFronts } from './world/premisesFront';
import { moorings } from './world/moorings';

export const BOATS = [
  {model:'skiff',name:'Gull Skiff',price:750,capacity:12},
  {model:'lobster_boat',name:'Lobster Boat',price:3500,capacity:32},
  {model:'trawler',name:'Herring Quay Trawler',price:9000,capacity:64},
];
export const METHODS = [
  {name:'Lobster pot',catch:'lobster',minutes:30,min:2,max:4,rate:27},
  {name:'Longline',catch:'seatrout',minutes:45,min:3,max:6,rate:24},
  {name:'Shrimp net',catch:'shrimp',minutes:60,min:5,max:10,rate:19},
];
export type Point={x:number;y:number};
export const range=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const cache=new WeakMap<City,ReturnType<typeof facilities>>();
function facilities(city:City) {
  const f=premisesFronts(city).find(p=>p.spec.id==='boat_shed');
  if (!f) return;
  const [x,y]=f.P((f.lo+f.hi)/2,1.8);
  const berths=moorings(city).filter(m=>m.berth).slice(-2);
  if (berths.length) return {x,y,dx:f.dx,dy:f.dy,berths};
}
export function yard(city:City) {
  if (!cache.has(city)) cache.set(city,facilities(city));
  return cache.get(city);
}
export function atYard(city:City,x:number,y:number) {
  const yrd=yard(city);
  return !!yrd && Math.hypot(x-yrd.x,y-yrd.y)<4 && (x-yrd.x)*yrd.dx+(y-yrd.y)*yrd.dy > -1.8;
}
export interface FleetCommand {
  t:'fleet'; op:'open'|'buy'|'launch'|'set'|'haul'|'inspect'|'moor'|'recall'|'sell';
  index?:number; tag?:string;
}
export interface FleetView {
  location:'yard'|'aboard'|'market'; note:string; boat?:number; active:boolean;
  skipper:boolean; count:number; gross:number; share:number; cleared:boolean; trading:boolean;
  guest:boolean; home:Point; crew:number; distance?:number; bearing?:string; ticket?:string;
  gear:{x:number; y:number; index:number; minutes:number; distance:number; bearing:string; tag:string}[];
  quantities:number[];
}
