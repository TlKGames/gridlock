// Creation settings travel with the seed. Keep them plain data across saves,
// lobby messages, the simulation worker and the terrain painter.
export interface Landscape { elevation:number; coast:number; river:number }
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
  return out;
}
export function sameLandscape(a=defaultLandscape(),b=defaultLandscape()){
  return a.elevation===b.elevation&&a.coast===b.coast&&a.river===b.river;
}
