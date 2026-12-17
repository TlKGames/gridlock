import type { City } from '../../shared/world/cityTypes';
import type { Census } from './census';

const cache = new WeakMap<Census, { at:number; residents:number[]; jobs:number[] }>();

// Stable block IDs, including households that aren't currently materialized as peds.
export function mapStats(city:City, census:Census, now=Date.now()){
  let data=cache.get(census);
  if(!data || now-data.at>=10000){
    const residents:number[]=Array(city.blocks.length).fill(0);
    const jobs:number[]=Array(city.blocks.length).fill(0);
    for(const r of census.residents){
      if(r.deceased || r.moved)continue;
      const h=census.households[r.household-1];
      if(h?.gone)continue;
      const home=h && city.lots[h.lot];
      if(home)residents[home.block]++;
      const work=r.job && city.lots[r.job.lot];
      if(work)jobs[work.block]++;
    }
    data={at:now,residents,jobs};
    cache.set(census,data);
  }
  return { t:'mapStats' as const, residents:data.residents, jobs:data.jobs };
}
