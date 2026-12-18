import {isRegion,type Region} from './regions';
// Creation settings travel with the seed. Keep them plain data across saves,
// lobby messages, the simulation worker and the terrain painter.
export interface Landscape { elevation:number; coast:number; river:number; generation?:Generation }
export const LANDMARKS = {
  airport:'Airport', speedway:'Motor speedway', rail:'Elevated train and feeder bus',
  zoo:'Zoo', prison:'State prison', base:'Military base', casino:'Casino', swiftbox:'Swiftbox fulfillment center',
} as const;
export type Landmark = keyof typeof LANDMARKS;
export const landmarks = Object.keys(LANDMARKS) as Landmark[];
export interface Generation { version:1|2|3|4|5|6|7|8; region?:Region; seed:number; omit?:Landmark[] }
export function generationFor(seed:number, choices:Partial<Record<Landmark,'Seed'|'On'|'Off'>>={},region?:Region):Generation|undefined{
  const omit=landmarks.filter((key,i)=>{
    // Independent deterministic rolls. Changing one choice never rerolls another.
    let n=Math.imul(seed ^ Math.imul(i+1,0x9e3779b9),0x85ebca6b);
    n=Math.imul(n^(n>>>16),0xc2b2ae35);
    return choices[key]==='Off' || (choices[key]!=='On' && seed!==CLASSIC_SEED && (n>>>0)<0x40000000);
  });
  if(region && seed!==CLASSIC_SEED)return {version:8,region,seed,...(omit.length?{omit}:{})};
  return omit.length ? {version:1,seed,omit} : seed===CLASSIC_SEED ? undefined : {version:1,seed};
}
export const CLASSIC_SEED=1337;
export function validGeneration(g?:Generation):g is Generation{
  return (g?.version===1 || ((g?.version===2||g?.version===3||g?.version===4||g?.version===5||g?.version===6||g?.version===7||g?.version===8) && isRegion(g.region))) && Number.isSafeInteger(g.seed) && g.seed>=0 && g.seed<=0xffffffff &&
    (g.omit===undefined || (Array.isArray(g.omit) && g.omit.length<=landmarks.length && g.omit.every(k=>landmarks.includes(k))));
}
export function parseCitySeed(text:string){
  return /^\d{1,10}$/.test(text) && Number(text)<=0xffffffff ? Number(text) : undefined;
}
export const PRESETS=['Flat','Plains','Hilly','Mountainous'] as const;
export const LEVELS=[0,20,65,100] as const;
export const defaultLandscape=():Landscape=>({elevation:65,coast:100,river:100});
export const preset=(n:number)=>n===0?0:n<=35?1:n<=75?2:3;
export function cleanLandscape(value:unknown,base=defaultLandscape()):Landscape{
  const out={...base};
  if(value&&typeof value==='object')for(const key of ['elevation','coast','river'] as const){
    const v=(value as Partial<Landscape>)[key];
    if(typeof v==='number'&&Number.isFinite(v))out[key]=Math.max(0,Math.min(100,Math.round(v)));
  }
  const g=(value as Landscape | undefined)?.generation;
  if(validGeneration(g))out.generation={version:g.version,...(g.version>=2?{region:g.region}:{}),seed:g.seed,...(g.omit?.length?{omit:landmarks.filter(k=>g.omit!.includes(k))}:{})};
  return out;
}
export function sameLandscape(a=defaultLandscape(),b=defaultLandscape()){
  return a.generation?.version===b.generation?.version && a.generation?.region===b.generation?.region && String(a.generation?.omit)===String(b.generation?.omit)&&a.generation?.seed===b.generation?.seed&&a.elevation===b.elevation&&a.coast===b.coast&&a.river===b.river;
}
