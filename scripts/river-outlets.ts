import assert from 'node:assert/strict';
import { community } from '../src/shared/fishing';
import { generationFor } from '../src/shared/landscape';
import { VEHICLES,vehicleIndex } from '../src/shared/packs';
import { afloat } from '../src/shared/sim/boat';
import { DT,emptyControls,newBody,stepVehicle } from '../src/shared/sim/physics';
import { CityMap,generateCity } from '../src/shared/world/city';
import { StaticWorld } from '../src/shared/world/collision';
import { depthAt } from '../src/shared/world/bathymetry';
import { setTide } from '../src/shared/world/coastHeight';
import { oceanOutlets } from '../src/shared/world/watershed';
import { riverShare,waterAt } from '../src/shared/world/waterways';

// All eleven sea outlets in the original randomized audit. Exercise actual
// hull clearance beyond the final survey point and return up the same channel.
const recipes=[
  [1168351276,'northeast',20,50,50],
  [1331864042,'greatLakes',65,100,0],
  [2229438459,'gulf',20,100,0],
  [1031459635,'pacific',0,100,0],
  [816979961,'northeast',100,100,0],
  [510003234,'greatLakes',0,0,100],
  [4294073118,'pacific',65,0,100],
] as const;
let count=0,trips=0;
for(const [seed,region,elevation,coast,river] of recipes){
  const generation=generationFor(seed,{},region)!;
  if(process.argv.includes('--legacy'))generation.version=7;
  const city=generateCity(seed,{landscape:{elevation,coast,river,generation}});
  const map=new CityMap(city),world=new StaticWorld(city);
  const valley=city.geography!.valley!;
  for(const [side,p] of [[valley.from,valley.channel[0]],[valley.to,valley.channel.at(-1)!]] as const){
    if(city.geography!.edges![side]!=='ocean')assert.equal(riverShare(map,p.x,p.y,'river'),1);
  }
  for(const o of oceanOutlets(city)){
    count++;
    const at=(d:number)=>({x:o.x+d*o.inX,y:o.y+d*o.inY});
    const shares:number[]=[];
    for(const tide of [0,180,360]){
      setTide(city,tide);
      shares.push(riverShare(map,o.x,o.y,'river'));
      const sea=at(-45),fan=(lateral:number)=>riverShare(map,sea.x-lateral*o.inY,sea.y+lateral*o.inX,'ocean');
      assert(fan(o.radius+5)>fan(-o.radius-5) && fan(o.radius+55)===0);
      if(region==='gulf'){
        const drum=(x:number,y:number)=>community(region,'river',riverShare(map,x,y,'river')).some(a=>a.f.id==='red_drum');
        assert(drum(o.x,o.y));
        const middle=valley.channel[256];
        assert(!drum(middle.x,middle.y));
      }
      let previous=0;
      for(let i=-340;i<=100;i++){
        const {x,y}=at(i/4),kind=waterAt(map,x,y);
        assert(kind && world.boatWater(x,y) && depthAt(map,x,y)>2,`dry channel ${seed} ${x} ${y}`);
        const fresh=riverShare(map,x,y,kind);
        assert(fresh>=previous && fresh-previous<.01,`abrupt plume ${seed} ${i} ${previous} ${fresh}`);
        previous=fresh;
      }
      assert(previous>.45&&previous<1);
      for(const id of ['skiff','speedboat','trawler'])for(const sign of [1,-1]){
        const start=at(sign===1?-65:16);
        const spec=VEHICLES[vehicleIndex(id)],b=newBody(start.x,start.y,Math.atan2(sign*o.inY,sign*o.inX));
        b.payload=82;
        const controls={...emptyControls(),throttle:1};
        assert(afloat(b,spec,world));
        const progress=()=>sign*((b.x-start.x)*o.inX+(b.y-start.y)*o.inY);
        for(let i=0;i<900 && progress()<81;i++)assert.equal(stepVehicle(b,spec,controls,DT,world,true),0);
        assert(progress()>=81,`blocked ${seed} ${id} ${tide} ${sign} ${progress()}`);
        trips++;
      }
    }
    assert(shares[0]<shares[1]&&shares[1]<shares[2]);
  }
}
assert.equal(count,11);
assert.equal(trips,198);
console.log({count,trips});
