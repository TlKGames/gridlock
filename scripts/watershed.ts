import assert from 'node:assert/strict';
import * as THREE from 'three';
import {drawValley} from '../src/client/render/valley';
import {BridgeFade} from '../src/client/render/bridgeFade';
import {WeatherView} from '../src/client/render/weather';
import {generationFor,defaultLandscape,cleanLandscape} from '../src/shared/landscape';
import {generateCity,CityMap} from '../src/shared/world/city';
import {StaticWorld} from '../src/shared/world/collision';
import {MAP_W,MAP_H} from '../src/shared/world/worldSpec';
import {riverDistance,offset,watershed,deckHeight} from '../src/shared/world/watershed';
import {waterAt} from '../src/shared/world/waterways';
import {center,point} from '../src/shared/world/frontier';

const pairs=new Set<string>();
for(const seed of [0,1,2,3,4,7,8,11,28,8731]){
  const landscape={...defaultLandscape(),generation:generationFor(seed,{},seed%2?'plains':'pacific')};
  assert.deepEqual(cleanLandscape(JSON.parse(JSON.stringify(landscape))),landscape);
  const c=generateCity(seed,{landscape}),map=new CityMap(c),world=new StaticWorld(c);
  const v=c.geography!.valley!;
  assert.deepEqual(v.channel,watershed(seed,landscape.river).channel);
  pairs.add([v.from,v.to].sort().join());
  const edge=(p:{x:number;y:number},i:number)=>[p.y,MAP_W-p.x,MAP_H-p.y,p.x][i];
  assert(Math.abs(edge(v.channel[0],v.from))<.001&&Math.abs(edge(v.channel.at(-1)!,v.to))<.001);
  const connected=new Set([0]);
  for(const id of connected)for(const k of c.nodes[id].segs){
    connected.add(c.segs[k].a);connected.add(c.segs[k].b);
  }
  assert.equal(connected.size,c.nodes.length);
  for(const p of v.channel){
    assert(world.boatWater(p.x,p.y));
    if(map.isWater(p.x,p.y))assert.equal(waterAt(map,p.x,p.y),'river');
    for(const sign of [-1,1]){
      const bank=offset(p,sign*p.radius);
      assert(Math.abs(riverDistance(c,bank.x,bank.y))<.5,'folded bank '+seed);
    }
  }
  const scene=new THREE.Scene(),water=drawValley(scene,map,new BridgeFade([]));
  assert.equal(water.getAttribute('banks').count,water.getAttribute('position').count);
  scene.updateMatrixWorld(true);
  const roads=c.segs.filter(s=>s.ux!==undefined);
  assert(roads.filter(s=>Math.abs(s.ux!*s.uy!)>.15).length>60);
  assert.equal(roads.filter(s=>s.bridge).length,v.crossings.length);
  for(const s of roads){
    const x=(s.x0+s.x1)/2,y=(s.y0+s.y1)/2;
    assert(map.onRoad(x,y)&&!map.isWater(x,y));
    assert(!map.blockAt(x,y));
    assert(map.nearestSegment(x,y).d<.01,'snap '+seed+' '+s.id);
    if(!s.bridge)continue;
    assert(world.boatWater(x,y));
    const ray=new THREE.Raycaster(new THREE.Vector3(x,10,y),new THREE.Vector3(0,-1,0));
    const hit=ray.intersectObjects(scene.children)[0];
    assert(Math.abs(hit.point.y-world.flightFloor(x,y))<.04);
    assert(Math.abs(hit.point.y-deckHeight(s,64))<.04);
  }
  for(const e of c.exits!)if(e.kind!=='ocean')for(let d=-75;d<=425;d+=5){
    const p=point(e.side,center(e,d),d);
    assert(!map.isWater(p.x,p.y),'flooded exit '+seed+' '+e.side+' '+d);
  }
}
assert.equal(pairs.size,6);
const sky=new WeatherView(new THREE.Scene());
sky.arrive({rain:1,cloud:1,storm:1,snow:0,fog:0});
sky.set([0,0,0]);
for(let i=0;i<190;i++){
  sky.update(.1,{x0:0,y0:0,x1:50,y1:50},20,0,null);
  if(!i)assert(sky.sky.rain>.99);
  if(i===89)assert(Math.abs(sky.sky.rain-.5)<.01);
}
assert.equal(sky.sky.rain,0);
sky.dispose();
console.log('All six river pairings, navigability, connected roads, bridge surfaces, highway exits and arrival weather passed');
