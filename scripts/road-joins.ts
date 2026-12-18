import assert from 'node:assert/strict';
import * as T from 'three';
import { survey,onPavement,side,station,outward,stopDistance,ABUTMENT,KERB_H } from '../src/shared/world/roadSurface';
import { generateCity,CityMap } from '../src/shared/world/city';
import { generationFor,defaultLandscape } from '../src/shared/landscape';
import { streetGround } from '../src/client/render/streetGround';
import { StaticWorld } from '../src/shared/world/collision';
import { highwaySection,shoreStart,point,center } from '../src/shared/world/frontier';
import { deckHeight } from '../src/shared/world/watershed';
import { laneOf } from '../src/server/game/ai/route';
import type { World } from '../src/server/game/world';

const times:number[]=[];
let seams=0,stops=0,mixed=0,bridges=0,exits=0;
const regions=['plains','pacific','mountains','gulf'] as const;
for(const version of [3,4,5] as const)for(const seed of version===3?[0,1,7]:[0,1,2,3,4,5,6,7,8,9,10,11]){
  const generation={...generationFor(seed,{},regions[seed%4])!,version};
  const city=generateCity(seed,{suburbanLayout:2,landscape:{...defaultLandscape(),generation}});
  const plan=survey(city),world=new StaticWorld(city),map=new CityMap(city);
  if(version===5){
    const lots=city.blocks.filter(b=>b.frontage!==undefined);
    assert(lots.length>0);
    for(const b of lots){
      const r=b.rect,x=(r.x0+r.x1)/2,y=(r.y0+r.y1)/2;
      for(const px of [r.x0+.01,x,r.x1-.01])for(const py of [r.y0+.01,y,r.y1-.01]){
        assert.equal(map.blockAt(px,py),b);
        assert(!map.onRoad(px,py)&&!map.isWater(px,py));
      }
      assert(plan.roads.has(b.frontage!)&&city.lots[b.lots[0]].building);
    }
    assert(!city.nodes.some(n=>n.segs.length===1&&plan.roads.has(n.segs[0])));
  }
  const meshes=new Map<number,T.Mesh>(),ray=new T.Raycaster();
  const material=new T.MeshBasicMaterial({side:T.DoubleSide});
  if(version===3)for(const id of seed===0?[2,289]:seed===1?[451]:[637]){
    assert(city.nodes[id].segs.some(k=>plan.roads.has(k)), 'saved junction moved');
  }
  for(const p of plan.patches){
    const vs=p.points;
    for(let i=0;i<vs.length;i++){
      const a=vs[i],b=vs[(i+1)%vs.length],d=vs[(i+2)%vs.length];
      assert((b.x-a.x)*(d.y-b.y)-(b.y-a.y)*(d.x-b.x)>=-1e-6,'folded pavement');
    }
  }
  for(const r of plan.roads.values()){
    const {seg:s,length}=r;
    if(s.bridge){
      for(const t of [ABUTMENT,length-ABUTMENT])assert(Math.abs(deckHeight(s,t)+KERB_H)<1e-6);
      bridges++;
    }
    for(const first of [true,false]){
      const n=city.nodes[first?s.a:s.b],end=first?r.start:r.end,sign=first?1:-1;
      const label='v'+version+' seed '+seed+' node '+n.id;
      if(end.transition){
        const row=station(r,first?0:length),u=outward(end.transition,n);
        assert(Math.abs(row.half-end.transition.width/2)<1e-6&&Math.abs(row.nx*u.x+row.ny*u.y)<1e-6,label);
      }else if(end.through){
        const q=plan.roads.get(end.other!.id)!,out=q.seg.a===n.id;
        const a=station(r,first?0:length),b=station(q,out?0:q.length);
        for(const u of [0,.2,a.half,a.half+2]){
          const p=side(a,u),v=side(b,first===out?-u:u);
          assert(Math.hypot(p.x-v.x,p.y-v.y)<1e-6,'bend seam '+label);
        }
        seams++;
      }
      if(n.segs.length>2){
        const back=stopDistance(city,s,n)!;
        const lane=laneOf({city} as World,s,first?-1:1,0);
        assert(Math.abs((lane.ex-n.x)*sign*s.ux!+(lane.ey-n.y)*sign*s.uy!-Math.min(back+1,.47*length))<1e-6,label);
        for(const id of n.segs)if(id!==s.id){
          const other=city.segs[id],d=outward(other,n);
          for(const t of [.3,1.95,3.6]){
            const x=sign*(s.ux!*(back+.2)+s.uy!*t),y=sign*(s.uy!*(back+.2)-s.ux!*t);
            assert(d.x*x+d.y*y<=0||Math.abs(x*d.y-y*d.x)>=other.width/2,'stop inside crossing '+label);
          }
        }
        stops++;
      }
      if(!n.segs.some(k=>city.segs[k].ux===undefined))continue;
      mixed++;
      for(const offset of [0,1,5,8,11,14]){
        const x=n.x+sign*s.ux!*offset,y=n.y+sign*s.uy!*offset;
        const ix=Math.floor(x/64)*64,iy=Math.floor(y/64)*64,key=ix+iy*65536;
        if(!meshes.has(key)){
          const start=performance.now(),geo=streetGround(map,ix,iy,64)!;
          times.push(performance.now()-start);
          const obj=new T.Mesh(geo,material);
          obj.position.set(ix+32,0,iy+32);obj.updateMatrixWorld();
          meshes.set(key,obj);
        }
        ray.set(new T.Vector3(x,world.flightFloor(x,y)+10,y),new T.Vector3(0,-1,0));
        const hits=ray.intersectObject(meshes.get(key)!),z=world.flightFloor(x,y);
        assert(hits.some(h=>h.object instanceof T.Mesh&&h.object.geometry.getAttribute('roadBed').getX(h.face!.a)===1),'snow mask '+label);
        assert(onPavement(city,x,y)&&hits.length&&hits.every(k=>Math.abs(k.point.y-z)<.02),'ground mismatch '+label);
      }
    }
  }
  for(const e of city.exits!)if(e.kind!=='ocean'){
    const d=shoreStart();
    assert.equal(highwaySection(e,d).half,e.width!/2);
    for(const delta of [-.01,0,1,16,32,48,60]){
      const p=point(e.side,center(e,d+delta),d+delta);
      assert(Math.abs(world.groundAt(p.x,p.y)-highwaySection(e,d+delta).z)<.02,'interstate joint '+seed+' '+e.side);
    }
    exits++;
  }
  for(const m of meshes.values())m.geometry.dispose();
  material.dispose();
}
times.sort((a,b)=>a-b);
assert(seams&&stops&&mixed&&bridges&&exits);
console.log({seams,stops,mixed,bridges,exits,tiles:times.length,p95ms:times[Math.floor(times.length*.95)]});
