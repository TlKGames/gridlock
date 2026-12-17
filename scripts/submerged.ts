import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CityMap,generateCity } from '../src/shared/world/city';
import { MEAN_SEA,seaHeight,setTide,TIDE_RANGE,waterLevel } from '../src/shared/world/coastHeight';
import { beachContour } from '../src/shared/world/shoreContours';
import { depthAt,seaFloor } from '../src/shared/world/bathymetry';
import { waterAt } from '../src/shared/world/waterways';
import { vegetation } from '../src/shared/world/aquaticHabitat';
import { Submerged } from '../src/client/render/submerged';
import { bedField } from '../src/client/render/bedField';

let probes=0,roots=0,faces=0,worst=0,large=0;
const types=new Set<string>();
const times:number[]=[];
for(const seed of [1337,42,99]){
  const city=generateCity(seed),map=new CityMap(city);
  const r=map.river!,beach=beachContour(city.beaches![0]);
  const scene=new THREE.Scene(),bed=new Submerged(scene,map),eye=new THREE.Vector3();
  const mid=(r.y0+r.y1)/2;
  const points=city.inland!.map(a=>[(a.x0+a.x1)/2,(a.y0+a.y1)/2]);
  const at=(d:number)=>beach.at(beach.length/2,beach.reach(beach.length/2)+d);
  points.push(at(9),at(21),[400,r.y0+10],[400,mid],[map.shore.lo,mid]);
  assert(depthAt(map,...at(26))>depthAt(map,...at(14))+3);
  assert(seaFloor(map,400,mid,'river')<seaFloor(map,400,r.y0+4,'river')-2);
  const m=new THREE.Matrix4();
  for(const [x,y] of points){
    for(const minute of [0,360]){
      setTide(city,minute);
      eye.set(x,6,y);
      bed.update(.1,eye);
      assert(bed.floor.visible);
      const g=bed.floor.geometry,pos=g.attributes.position,idx=g.index!;
      const seen=new Set<number>();
      for(let i=0;i<g.drawRange.count;i+=3){
        let u=0,v=0,h=0,valid=true;
        for(let j=i;j<i+3;j++){
          const k=idx.getX(j),a=pos.getX(k),b=pos.getZ(k),z=pos.getY(k);
          u+=a/3;v+=b/3;h+=z/3;
          const kind=waterAt(map,a,b);
          if(!kind){valid=false;continue;}
          if(seen.has(k))continue;
          seen.add(k);
          types.add(kind);
          assert(Math.abs(waterLevel(map,a,b)-depthAt(map,a,b)-z)<.0001,[seed,kind,a,b,z].join(' '));
          probes++;
        }
        if(!valid||!waterAt(map,u,v))continue;
        const err=Math.abs(waterLevel(map,u,v)-depthAt(map,u,v)-h);
        faces++;worst=Math.max(worst,err);
        if(err>.1)large++;
      }
      for(let i=0;i<bed.weeds.count;i++){
        bed.weeds.getMatrixAt(i,m);
        const e=m.elements,a=e[12],b=e[14],z=e[13];
        assert(waterAt(map,a,b));
        assert(Math.abs(z+.025-waterLevel(map,a,b)+depthAt(map,a,b))<.0001);
        assert(z+e[5]<waterLevel(map,a,b),'submerged tip');
        roots++;
      }
    }
  }
  const [u,v]=at(10);
  eye.set(u,4,v);
  bed.update(.1,eye);
  const first=bed.weeds.instanceMatrix.array.slice(0,16*bed.weeds.count);
  assert(first.length>0);
  const version=bedField(map).bedGrid.value.version;
  bed.update(.1,eye);
  assert.equal(bedField(map).bedGrid.value.version,version);
  city.region='gulf';bed.update(.1,eye);
  assert.notDeepEqual(bed.weeds.instanceMatrix.array.slice(0,16*bed.weeds.count),first);
  city.region='atlantic';
  for(let i=1;i<=24;i++){
    eye.set(u+i*2,4,v);
    const start=performance.now();bed.update(.1,eye);times.push(performance.now()-start);
  }
  bed.update(.1,eye.set(u,4,v));
  assert.deepEqual(bed.weeds.instanceMatrix.array.slice(0,16*bed.weeds.count),first);
  bed.update(.1,eye.set(1000,6,700));
  assert(!bed.floor.visible&&!bed.weeds.visible&&!bed.rocks.visible);
  assert.equal(seaHeight(city),MEAN_SEA-TIDE_RANGE);
}
assert.equal(vegetation('ocean',.44,0,0,42),undefined);
assert.equal(vegetation('river',7,1,2,42),undefined);
assert.equal(types.size,5);
assert(roots>100&&probes>10000);
console.log({probes,roots,faces,worst,large,medianMs:times.sort((a,b)=>a-b)[times.length/2]});
assert(worst<.17&&large<faces*.001);
