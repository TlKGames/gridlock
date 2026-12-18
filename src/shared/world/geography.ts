import { DISTRICTS } from '../packs';
import { Rng } from '../rng';

// Version 1 uses a separate stream so drawing a new district name cannot
// perturb the road, lot or population streams. Never edit pack data in place.
const roots = ['Alder','Birch','Cedar','Copper','Elm','Falcon','Glen','Granite','Hawk','Lake','Maple','Mill','Oak','Pine','Red','Silver','Spring','Stone','West','Willow'];
const endings = ['bay','brook','burg','dale','field','ford','haven','mont','port','ton','view','wick','wood'];
const quarters = ['Heights','Grove','Hill','Park','Point','Ridge','Crossing','Square','Vale','Gardens','Row','Terrace'];
export function cityPlan(seed:number) {
  const rng = new Rng(seed ^ 0x43277);
  const names = new Rng(seed ^ 0x110af);
  const name = names.pick(roots) + names.pick(endings);
  const pool = names.shuffle(roots.flatMap(r => quarters.map(q => r+' '+q)));
  const extent = rng.range(.83,1.13);
  const density = rng.range(.89,1.14);
  const pattern = rng.pick(['Boulevards','Long blocks','Ward grid'] as const);
  const riverAt = rng.range(.38,.53);
  const riverWidth = rng.int(90,146);
  const railAt = rng.range(.25,.42);
  const core = rng.range(.36,.62);
  // Permute urban neighbourhoods, keeping waterfront, port and runway
  // anchors on their intended edges. District indices still identify zones.
  const movable = DISTRICTS.filter(d=>['residential','projects','barrio','commercial','industrial'].includes(d.zone));
  const anchors = rng.shuffle([...movable]);
  const districts = DISTRICTS.map(d=>{
    const label = pool.pop()!;
    if(d.zone==='airport') return {...d,name:name+' Airport'};
    const a = movable.includes(d) ? anchors.pop()! : d;
    const x = a.x<1 ? a.x*extent : extent+(a.x-1)*(1.5-extent)*2;
    return {...d,name:d.zone==='harbour'?name+' Quay':label,
      x:Math.min(1.46,Math.max(.065,x+rng.range(-.04,.04))),
      y:d.zone==='harbour'?.96:Math.min(.94,Math.max(.06,a.y+rng.range(-.045,.045))),
      weight:(d.weight??1)*rng.range(.8,1.23)};
  });
  return { name, districts, extent, density, pattern, riverAt, riverWidth, railAt, core,
    arterialEvery:rng.int(3,5), highwayX:rng.range(.30,.71), highwayY:rng.range(.27,.42),
    beaches:rng.int(3,8), lakes:rng.int(2,5), islands:rng.int(2,5) };
}
export type CityPlan = ReturnType<typeof cityPlan>;
