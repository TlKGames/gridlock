import assert from 'node:assert/strict';
import * as THREE from 'three';
import { World } from '../src/server/game/world';
import { mooredBoats } from '../src/server/game/systems/moorings';
import { VEHICLES, vehicleIndex } from '../src/shared/packs';
import { newBody, emptyControls } from '../src/shared/sim/physics';
import { afloat, stepBoat } from '../src/shared/sim/boat';
import { beachContour, channelOf } from '../src/shared/world/shoreContours';
import { bankBed, bankLine, beachBed, BEACH_GRADE, MEAN_SEA, seaHeight } from '../src/shared/world/coastHeight';
import { depthAt, SWIM_DEPTH } from '../src/shared/world/bathymetry';
import { harbourPoint, MOLE_OUT } from '../src/shared/world/harbour';
import { riverShare } from '../src/shared/world/waterways';
import { shoreWorks } from '../src/client/render/shoreWorks';
import { Beaches } from '../src/client/render/beaches';

let probes=0,boats=0,harbours=0,triangles=0;
const orientations=new Set<string>();
for(const seed of [1337,42,99]){
  const w=new World(seed),{map,city,statics}=w,r=map.river!,ch=channelOf(map);
  const mid=(r.y0+r.y1)/2,{lo,hiX}=map.shore;
  const berths=mooredBoats(w);
  const shares:number[]=[];
  const wet=(x:number,y:number,water:boolean)=>{
    assert.equal(map.isWater(x,y),water,'foot '+[seed,x,y]);
    assert.equal(statics.boatWater(x,y),water,'hull '+[seed,x,y]);
    assert.equal(depthAt(map,x,y)>0,water,'depth '+[seed,x,y]);
    probes++;
  };
  for(const time of [0,360]){
    w.gameMinutes=time;
    const z=seaHeight(city);
    for(const b of berths){
      assert(afloat({...b,vx:0,vy:0,av:0,alt:0},VEHICLES[b.type],statics));
      boats++;
    }
    for(const h of city.harbours??[]){
      const tip=h.a+Math.min(150,(h.b-h.a)*.6);
      for(let d=MOLE_OUT-10;d<=MOLE_OUT+10;d++)wet(...harbourPoint(h,(tip+h.b)/2,d),true);
      harbours++;
    }
    for(const b of city.beaches??[]){
      orientations.add(b.shore);
      const f=beachContour(b);
      let max=0,min=Infinity;
      for(let u=4;u<f.length-4;u+=3){
        const reach=f.reach(u),line=reach+(MEAN_SEA-z)/BEACH_GRADE;
        max=Math.max(max,reach);min=Math.min(min,reach);
        wet(...f.at(u,line-.15),false);
        wet(...f.at(u,line+.15),true);
        assert(depthAt(map,...f.at(u,reach+18))>SWIM_DEPTH);
        assert(Math.abs(depthAt(map,...f.at(u,reach+6))-depthAt(map,...f.at(u,reach+6.001)))<.002);
      }
      assert(max-min>6);
    }
    if(time===360){
      let i=0;
      for(let j=1;j<=ch.count;j++)if(ch.scale(lo+j*ch.step,true)>ch.scale(lo+i*ch.step,true))i=j;
      const boat=newBody(lo+i*ch.step,r.y0+3,0),spec=VEHICLES[vehicleIndex('skiff')];
      assert(!afloat(boat,spec,statics));
      stepBoat(boat,spec,emptyControls(),1/30,statics,true);
      assert(afloat(boat,spec,statics)&&boat.y<mid,'legacy boat returns to the near bank');
    }
    let offsetMin=0,offsetMax=0,narrow=Infinity;
    for(let i=0;i<ch.count;i++){
      const x=lo+(i+.5)*ch.step;
      assert(statics.boatWater(x,mid));
      const a=ch.scale(x,true),b=ch.scale(x,false);
      const center=(a-b)*bankLine(z)/2;
      offsetMin=Math.min(offsetMin,center);offsetMax=Math.max(offsetMax,center);
      narrow=Math.min(narrow,r.y1-r.y0-(a+b)*bankLine(z));
      for(const sign of [1,-1]){
        const scale=sign===1?a:b;
        if(scale<=1)continue;
        const line=(sign===1?r.y0:r.y1)+sign*scale*bankLine(z);
        wet(x,line-sign*.1,false);
        wet(x,line+sign*.1,true);
        assert(!map.onRoad(x,line-sign*.1));
        assert(Math.abs(statics.groundAt(x,line)-z)<1e-5);
      }
    }
    assert(offsetMax-offsetMin>5&&narrow>30);
    for(const b of city.bridges){
      const x=(b.x0+b.x1)/2;
      assert.equal(ch.scale(x,true)+ch.scale(x,false),2);
      assert(!map.isWater(x,mid)&&statics.boatWater(x,mid));
    }
    for(const x of [lo,hiX]){
      const dir=x===lo?1:-1;
      assert(Math.abs(riverShare(map,x+dir*.001,mid,'river')-riverShare(map,x-dir*.001,mid,'ocean'))<.001);
      assert(riverShare(map,x-dir*35,mid+dir*37,'ocean')>riverShare(map,x-dir*35,mid-dir*37,'ocean'));
    }
    shares.push(riverShare(map,lo-22,mid,'ocean'));
    console.log(seed,time,'minimum channel',narrow.toFixed(2),'center range',(offsetMax-offsetMin).toFixed(2));
  }
  assert(shares[1]>shares[0]);
  if(seed!==1337)continue;
  // Bayhaven's industrial east shore lacks a beach on these seeds. Mirror a
  // beach there in isolation to exercise the fourth frame without moving docks.
  const east={shore:'e' as const,rect:{x0:hiX,x1:hiX+30,y0:260,y1:520}};
  const mirror={...city,beaches:[east]},f=beachContour(east);
  for(let u=0;u<=260;u+=2){
    const [x,y]=f.at(u,f.reach(u));
    assert(x>hiX&&y===260+u);
    assert(Math.abs(beachBed(mirror,x,y)!-MEAN_SEA)<1e-5);
  }
  orientations.add(east.shore);
  const scene=new THREE.Scene();
  shoreWorks(scene,map);new Beaches(scene,city);
  let worst=0;
  for(const mesh of scene.children){
    if(!(mesh instanceof THREE.Mesh)||!['Tidal bank','Beach slope'].includes(mesh.name))continue;
    const g=mesh.geometry,p=g.attributes.position,idx=g.index;
    for(let i=0;i<idx.count;i+=3){
      const avg=(k:number)=>(p.array[3*idx.getX(i)+k]+p.array[3*idx.getX(i+1)+k]+p.array[3*idx.getX(i+2)+k])/3;
      const x=avg(0),y=avg(2),z=avg(1);
      if(z< -1.42||z>-.58)continue;
      const bed=mesh.name==='Beach slope'?beachBed(city,x,y):bankBed(map,x,y);
      if(bed===undefined)continue;
      worst=Math.max(worst,Math.abs(z-bed));
      triangles++;
    }
  }
  console.log('tidal triangles',triangles,'max vertical error',worst);
  assert(triangles>1000&&worst<.05);
}
assert(orientations.size===4&&boats>0&&harbours>0);
console.log({probes,boats,harbours,orientations});
