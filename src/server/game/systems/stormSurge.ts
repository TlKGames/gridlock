import type { World } from '../world';
import { floodWire, head, PEAK, prepareFlood, setFlood, surge, type FloodWire } from '../../../shared/world/flood';
import { tideAt, tidal } from '../../../shared/world/coastHeight';
import { WEATHER_KINDS, freezes, skyOf } from '../../../shared/world/weather';
import { REGIONS } from '../../../shared/regions';
import { dateOf } from '../../../shared/calendar';

const sky={rain:0,storm:0,cloud:0,fog:0,snow:0};
const timers=new WeakMap<World,number>();
// Small swell in rain, overtopping in a wet storm. Drainage keeps streets
// wet after the sea has started to recede. Sample twice a second.
export function stormStep(w:World,dt:number){
  if(!tidal(w.city)||!w.city.landscape)return;
  const elapsed=(timers.get(w)??0)+dt;
  if(elapsed<.5-1e-8){timers.set(w,elapsed);return;}
  timers.set(w,0);
  const {from,to,t}=w.weather;
  skyOf(from,to,t,sky,REGIONS[w.settings.region].cold && freezes(dateOf(w.calendarDay,0,w.calendar).season));
  const target=sky.rain*(.15+(PEAK-.15)*sky.storm);
  const old=surge(w.city);
  if(!target && !old && !head(w.city))return;
  const rise=old+Math.max(-elapsed*.014,Math.min(elapsed*.024,target-old));
  const retained=Math.max(0,head(w.city)-elapsed*(.006-.003*sky.rain),tideAt(w.gameMinutes)+rise);
  if(target>.35 || retained>0)prepareFlood(w.map);
  setFlood(w.city,[Math.round(rise*1000),Math.round(retained*1000)]);
}

export interface StormSave { water:FloodWire; from:number; to:number; t:number; left:number }
export function saveStorm(w:World):StormSave|undefined{
  const water=floodWire(w.city),{from,to,t,until}=w.weather;
  // A room can hibernate between a crossing and its first join, before
  // rain accumulates any surface water. Save dry spells and transitions too.
  return {water:water?[...water]:[0,0],from,to,t,left:Math.max(0,until-w.time)};
}
export function restoreStorm(w:World,s?:StormSave){
  const valid=(i:number)=>Number.isInteger(i)&&i>=0&&i<WEATHER_KINDS.length;
  if(!s||!valid(s.from)||!valid(s.to)||!Number.isFinite(s.t)||s.t<0||s.t>1||
    !Number.isFinite(s.left)||s.left<0||s.left>86400)return;
  setFlood(w.city,s.water);
  if(!floodWire(w.city) && !(s.water?.[0]===0 && s.water?.[1]===0))return;
  w.weather={from:s.from,to:s.to,t:s.t,until:w.time+s.left};
  if(head(w.city))prepareFlood(w.map);
}
