// Four short lists per storey in one shared texture. The far view paints the
// same openings that the near view cuts through to the actual geometry.
import * as THREE from 'three';
import type { City } from '../../shared/world/cityTypes';
import { doorsOf } from '../../shared/world/doors';
import { LEVEL_BAND } from '../../shared/world/levels';
import { streetPlan, streetProfile, hasStreetShell } from './streetWindows';
import { upperPlan } from './floorShell';
import { lookOf } from './doorStyle';

export function* facadePlan(city: City) {
  const starts = new Map<number,number>();
  const values: number[] = [0,0,0,0];
  const doors = doorsOf(city).filter(d => d.street || d.rear);
  const entrances = new Map<number,typeof doors>();
  for(const d of doors) {
    const list=entrances.get(d.k)??[];
    list.push(d);
    entrances.set(d.k,list);
  }
  for(const [k,i] of city.interiors.entries()){
    if(k%24===0)yield;
    if(!hasStreetShell(city,i))continue;
    const start=values.length/4;
    starts.set(i.building,start);
    // Store linear RGB in the spare header component. A float holds 24 exact bits.
    const trim = new THREE.Color(streetProfile(i).trim).getHex(THREE.LinearSRGBColorSpace);
    values.push(i.floors.length,i.wallH,i.terminal?1:0,trim);
    const offset=values.length;
    for(let j=0;j<=i.floors.length;j++)values.push(...Array(16).fill(0));
    for(let f=0;f<=i.floors.length;f++){
      const floor=i.floors[f-1], room=floor?.rect??i.room;
      const plan=floor?upperPlan(floor):streetPlan(city,i);
      const sides:number[][]=[[],[],[],[]];
      const r=city.buildings[i.building].rect;
      const planes=[r.y0,r.x1,r.y1,r.x0];
      const side=(h:boolean,x:number,y:number)=>h?(y<(room.y0+room.y1)/2?0:2):(x<(room.x0+room.x1)/2?3:1);
      for(const [w,openings] of plan){
        const q=w.rect,h=q.x1-q.x0>q.y1-q.y0;
        const face=side(h,q.x0,q.y0);
        if (floor) planes[face]=[q.y0,q.x1-f*LEVEL_BAND,q.y1,q.x0-f*LEVEL_BAND][face];
        const list=sides[face];
        for(const {rect:r,sill,head} of openings)
          list.push(h?r.x0-f*LEVEL_BAND:r.y0,h?r.x1-f*LEVEL_BAND:r.y1,sill,head);
      }
      if(!f)for(const w of i.walls)if(w.glass){
        const r=w.rect,h=r.x1-r.x0>r.y1-r.y0;
        sides[side(h,r.x0,r.y0)].push(h?r.x0:r.y0,h?r.x1:r.y1,.5,i.wallH-.35);
      }
      if(!f)for(const d of entrances.get(k)??[]){
        const h=!!d.ux, mid=h?d.x:d.y;
        const style=lookOf(d,i)==='glass'?2:1;
        sides[side(h,d.x,d.y)].push(mid-d.half,mid+d.half,-(style*2+d.leaves-1),d.h);
      }
      sides.forEach((list,face)=>{
        const j=offset+16*f+face*4;
        values[j]=values.length/4;
        values[j+1]=list.length/4;
        values[j+2]=planes[face];
        values.push(...list);
      });
    }
  }
  const width=1024,height=Math.ceil(values.length/(width*4));
  const data=new Float32Array(width*height*4);
  data.set(values);
  const texture=new THREE.DataTexture(data,width,height,THREE.RGBAFormat,THREE.FloatType);
  texture.needsUpdate=true;
  return {texture,starts};
}

export const PLAN_GLSL = /* glsl */ `
  uniform highp sampler2D uPlan;
  flat varying vec3 vPlan;
  vec4 planAt(int index) {
    return texelFetch(uPlan,ivec2(index%1024,index/1024),0);
  }
`;
