import type {WeaponPart} from './packs/types';
type Size=[number,number];
const cache=new WeakMap<WeaponPart[],Size>();
// Project the same tilted parts as the renderer. Rods and cues break down
// into sections in a bag. Long arms have a coarser packing scale.
export function footprint(spec:{id:string;model?:WeaponPart[];cells?:Size},gun=false):Size{
  const parts=spec.model;
  if(!parts?.length)return spec.cells??(gun?[2,1]:[1,1]);
  const cached=cache.get(parts);
  if(cached)return cached;
  let left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity;
  for(const p of parts){
    const c=Math.abs(Math.cos(p.tilt??0)),s=Math.abs(Math.sin(p.tilt??0));
    const w=p.x[1]-p.x[0],h=p.y[1]-p.y[0],x=(p.x[1]+p.x[0])/2,y=(p.y[1]+p.y[0])/2;
    const dx=(w*c+h*s)/2,dy=(w*s+h*c)/2;
    left=Math.min(left,x-dx);right=Math.max(right,x+dx);
    bottom=Math.min(bottom,y-dy);top=Math.max(top,y+dy);
  }
  const sections=spec.id.startsWith('rod_')?5:spec.id.startsWith('cue_')?3:1;
  const cells=(length:number,unit:number)=>Math.max(1,Math.ceil(length/unit-1e-6));
  const size:Size=[cells((right-left)/sections,gun?(right-left<.35?.18:.235):.16),cells(top-bottom,gun?.18:.16)];
  // Pack oversized catches into two rows, leaving room for tackle. World size and weight stay intact.
  if(spec.id.startsWith('catch_') && size[0]>5){size[0]=5;size[1]=Math.min(2,size[1]);}
  cache.set(parts,size);
  return size;
}
