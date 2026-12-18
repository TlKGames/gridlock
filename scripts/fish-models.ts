import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Vector3} from 'three';
import {FISH,community} from '../src/shared/fishing';
import {CityMap,generateCity} from '../src/shared/world/city';
import {waterAt,riverShare} from '../src/shared/world/waterways';
import {waterLevel,setTide,seaHeight,tideAt} from '../src/shared/world/coastHeight';
import {depthAt} from '../src/shared/world/bathymetry';
import {LAND_SIGHT,offshore} from '../src/shared/sim/offshore';
import {FishModel,fishPortrait,flatFish,HookedFish,catchSpecies} from '../src/client/render/fishModels';
import {Shoal} from '../src/client/render/fishingWater';

const pictures=new Set<string>(),hook=new HookedFish();
for(const [i,f] of FISH.entries()){
  assert.equal(catchSpecies('catch_'+f.id),i);
  const length=f.max*.0254;
  hook.follow({species:i,length,color:i%4,jump:false},new Vector3(),0,i);
  assert.equal(hook.children.length,1);
  const fish=hook.children[0] as FishModel;
  assert.equal(fish.species,i);
  assert.equal(hook.scale.x,length);
  assert.equal(fish.rotation.x,flatFish(i)?-Math.PI/2:0);
  const {position,color,normal}=fish.geometry.attributes;
  for(const attr of [position,color,normal]){
    assert.equal(attr.count,position.count);
    assert(attr.array.every(Number.isFinite));
  }
  fish.geometry.computeBoundingBox();
  const extent=fish.geometry.boundingBox!.getSize(new Vector3());
  assert(extent.x>=.99&&extent.x<1.1&&extent.y>.1&&extent.z>.08,f.id);
  const picture=fishPortrait(i,192,96);
  assert(picture.filter((v,k)=>k%4===3&&v).length>1400,f.id);
  pictures.add(createHash('sha256').update(picture).digest('hex'));
}
assert.equal(pictures.size,FISH.length);
const city=generateCity(1337),map=new CityMap(city),school=new Shoal();
const eye=new Vector3(),waters=new Set<string>(),seen=new Set<string>();
let samples=0;
function inspect(x:number,z:number,time=0){
  school.nearby(map,eye.set(x,2,z),time);
  const visible=(school.children as FishModel[]).filter(f=>f.visible);
  assert(school.children.length<=100);
  for(const fish of visible){
    const {x,y,z}=fish.position,kind=waterAt(map,x,z),f=FISH[fish.species];
    assert(kind);
    const below=waterLevel(map,x,z)-y;
    assert(below>0&&below<depthAt(map,x,z));
    assert.equal(map.marinaHeight(x,z),undefined);
    const deep=kind==='ocean'&&offshore(x,z)>=LAND_SIGHT;
    assert(community(city.region!,kind,riverShare(map,x,z,kind),deep).some(o=>o.f===f),f.id+' '+kind+' '+x+' '+z);
    waters.add(deep?'offshore':kind);seen.add(f.id);samples++;
  }
  return visible.map(f=>[f.species,...f.position.toArray(),f.rotation.y]).sort();
}
city.region='atlantic';
const first=inspect(420,-280);
assert(first.length);
assert.notDeepEqual(first,inspect(420,-280,3));
inspect(800,600);
assert.deepEqual(first,inspect(420,-280));
for(const row of inspect(421,-279))if(Math.hypot(row[1]-420,row[3]+280)<12)assert(first.some(a=>a.every((v,i)=>v===row[i])));
for(const region of ['gulf','mountains','pacific','northeast','atlantic'] as const){
  city.region=region;
  for(let x=120;x<630;x+=35)for(const z of [-280,-28,(map.river!.y0+map.river!.y1)/2])inspect(x,z,x);
  for(const r of [...city.inland!,...city.ponds]){
    for(let x=r.x0;x<r.x1;x+=16)inspect(x,(r.y0+r.y1)/2,x);
  }
}
assert.equal(waters.size,6);
assert.equal(seen.size,FISH.length);
// Arriving before the tide turns must give the same fish as a fresh visit.
let sites=0,occupied=0;
for(const {rect:r} of city.beaches??[]){
  for(let x=r.x0+6;x<r.x1;x+=30)for(let z=r.y0+6;z<r.y1;z+=5){
    setTide(city,0);
    inspect(x,z);
    setTide(city,360);
    const retained=inspect(x,z,240);
    school.nearby(map,eye.set(-400,2,-400),240);
    assert.deepEqual(inspect(x,z,240),retained,'tide history at '+x+', '+z);
    assert.equal(seaHeight(city),tideAt(360));
    if(retained.length)occupied++;
    sites++;
    school.nearby(map,eye.set(-400,2,-400),240);
  }
}
assert(sites>0&&occupied>0);
school.dispose();
assert.equal(school.children.length,0);
console.log({portraits:pictures.size,samples,waters,observed:seen.size,sites,occupied});
