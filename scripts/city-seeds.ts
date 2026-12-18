import assert from 'node:assert/strict';
import { generationFor, landmarks, defaultLandscape, parseCitySeed, sameLandscape } from '../src/shared/landscape';
import { generateCity, CityMap } from '../src/shared/world/city';
import { SERVICES, ZONES } from '../src/shared/packs';
import { Room } from '../src/server/room';
import { localEnv } from '../src/server/db/roomStorage';
import { recoverRoomSave, RoomRecoveryError } from '../src/server/roomRecovery';
import { loadRoom } from './saveStore';
import { feederRoute } from '../src/shared/world/busRoute';

for(const input of ['-1','1e6','42.5','','4294967296'])assert.equal(parseCitySeed(input),undefined);
assert.equal(parseCitySeed('0'),0);
assert.equal(parseCitySeed('4294967295'),4294967295);
assert.equal(generationFor(1337),undefined);
const classic=generateCity(1337);
assert.deepEqual([classic.nodes.length,classic.segs.length,classic.lots.length,classic.buildings.length],[641,1082,3336,2727]);
const settings=(seed:number,mode:'Seed'|'On'|'Off')=>({...defaultLandscape(),
  generation:generationFor(seed,Object.fromEntries(landmarks.map(k=>[k,mode])))});
assert(!sameLandscape(settings(42,'Off'),settings(42,'On')));
for(const [seed,mode] of [[42,'On'],[9,'On'],[2898358888,'On'],[0,'Off'],[4294967295,'Seed'],[1337,'Off']] as const){
  const landscape=settings(seed,mode);
  const city=generateCity(seed,{landscape}),map=new CityMap(city);
  const active=(key:string)=>city.services.some(p=>SERVICES[p.spec].id===key);
  const flags={airport:!!city.airports?.length,rail:!!city.railway?.stations.length,speedway:!!city.circuits?.length,
    base:city.blocks.some(b=>ZONES[b.zone].id==='base'),zoo:active('zoo'),prison:active('prison'),casino:active('casino'),swiftbox:active('swiftbox')};
  for(const k of landmarks)assert.equal(flags[k],!landscape.generation?.omit?.includes(k),seed+' '+k);
  assert(active('jail'));
  if(seed===9)assert(active('public_works'));
  if(!flags.rail)assert(!feederRoute(city) && !city.xs.some(x=>x.rail));
  if(seed===1337)continue;
  assert(city.harbours?.length && city.inland!.length>=3);
  assert(city.segs.filter(s=>s.bridge && s.highway).length>=2);
  assert(city.islands!.length>=2);
  for(const a of city.islands!){
    assert(!map.isWater(a.x,a.y));
    assert(map.isWater(a.x,a.y+a.ry+1));
    assert(!city.bridges.some(b=>b.x0<a.x+a.rx && b.x1>a.x-a.rx));
  }
  const reached=new Set([0]);
  for(const id of reached)for(const k of city.nodes[id].segs){
    const s=city.segs[k];reached.add(s.a);reached.add(s.b);
  }
  assert.equal(reached.size,city.nodes.length);
}
const landscape=settings(0,'Off');
const room=new Room('SEED',1337,undefined,undefined,undefined,false,{...localEnv('SEED'),landscape});
room.stop();
for(const name of ['Host','Guest']){
  let welcome;
  const pl=room.join(name,{send(raw){const m=JSON.parse(raw);if(m.t==='welcome')welcome=m;},close(){}});
  room.stop();
  assert.notEqual(typeof pl,'string');
  assert.deepEqual((welcome as any)?.landscape,landscape);
  assert.equal((welcome as any)?.seed,0);
}
for(let i=0;i<35;i++)room.tick();
await room.persist();
const save=loadRoom('SEED')!;
assert.equal(save.seed,0);
const restored=new Room('SEED',1337,undefined,undefined,undefined,true);
restored.stop();
assert.equal(restored.world.seed,0);
assert.deepEqual(restored.world.city.segs,room.world.city.segs);
assert.deepEqual(restored.world.city.landscape,landscape);
assert.equal(restored.world.gameMinutes,save.gameMinutes);
assert.throws(()=>recoverRoomSave('SEED',1337,[{slot:'current',body:{json:JSON.stringify({...save,seed:1})}}]),RoomRecoveryError);
console.log('Classic, generated cities, landmarks, connected roads, islands, two welcomes and save recovery passed');
