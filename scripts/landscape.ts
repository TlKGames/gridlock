import assert from 'node:assert/strict';
import { cleanLandscape,defaultLandscape,LEVELS,preset } from '../src/shared/landscape';
import { generateCity,CityMap } from '../src/shared/world/city';
import { streetGrades } from '../src/shared/world/streetGrades';
import { beachContour,channelOf } from '../src/shared/world/shoreContours';
import { LEVEL_BAND } from '../src/shared/world/levels';

assert.deepEqual(cleanLandscape({coast:-7,river:Infinity,elevation:200}),{coast:0,river:100,elevation:100});
assert.deepEqual(cleanLandscape({coast:'1'}),defaultLandscape());
let previous=-1;
for(const [i,elevation] of LEVELS.entries()){
  assert.equal(preset(elevation),i);
  const landscape={elevation,coast:i%2?100:0,river:i%2?0:100};
  const city=generateCity(1337,{landscape}),map=new CityMap(city);
  const g=streetGrades(map),field=g.district!;
  const ch=channelOf(map);
  let spread=0;
  for(let j=0;j<=ch.count;j++)spread=Math.max(spread,ch.scale(map.shore.lo+j*ch.step,true)-1);
  assert.equal(spread>1,!!landscape.river);
  const beach=beachContour(city.beaches![0]);
  assert.equal(Math.abs(beach.reach(beach.length*.25)-beach.depth)>1,!!landscape.coast);
  assert.equal(g.sites.length>0 || !!field.mountains,elevation>0);
  for(const b of city.buildings){
    const r=b.rect,z=field.height(r.x0,r.y0);
    for(const x of [r.x0,r.x1])for(const y of [r.y0,r.y1]){
      assert(Math.abs(field.height(x,y)-z)<1e-5,'foundation');
      assert(Math.abs(field.height(x+LEVEL_BAND,y)-z)<1e-5,'upper floor');
    }
  }
  let max=0;
  for(let x=80;x<map.shore.hiX;x+=4)for(let y=80;y<map.shore.hiY;y+=4)
    max=Math.max(max,field.height(x,y));
  console.log(elevation,field.pads.length,'raised blocks, peak',(max/.3048).toFixed(1),'ft');
  assert(max>previous);
  if(!elevation)assert.equal(max,0);
  if(elevation===65)assert(field.pads.length>=100&&max>8);
  if(elevation===100)assert(max>20);
  previous=max;
}
