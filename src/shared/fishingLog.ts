import type { Catch } from './fishing';

export const RANKINGS={
  biggest:'Heaviest fish',longest:'Longest fish',count:'Most catches',
  species:'Most species',weight:'Total weight',rare:'Rare catches',
};
export type Ranking=keyof typeof RANKINGS;
export interface RankRow {
  rank:number; name:string; me:boolean; score:number; species?:number;
}
export interface FishBoard {
  region?:import('./regions').Region;
  metric:Ranking; species?:number; rows:RankRow[]; entrants:number;
}

export interface SpeciesStats {
  count:number; pounds:number; longest:number; rare:number; released:number; earned:number;
}
export function totals(entries:Catch[]){
  const species:Record<number,SpeciesStats>={};
  for(const c of entries){
    const s=species[c.species]??={count:0,pounds:0,longest:0,rare:0,released:0,earned:0};
    s.count++;
    s.pounds+=c.pounds;
    s.longest=Math.max(s.longest,c.inches);
    if(c.rare)s.rare++;
    if(c.released)s.released++;
    if(c.sold)s.earned+=c.price;
  }
  return species;
}
