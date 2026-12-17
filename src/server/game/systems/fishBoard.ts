import type { Region } from '../../../shared/regions';
import type { FishingBook } from '../../../shared/fishing';
import type { FishBoard, Ranking, RankRow } from '../../../shared/fishingLog';

export interface AnglerProfile { name?:string; fishing?:FishingBook }
type Score={score:number;species?:number};

// Books are append-only. A sale or release never changes the measured fish.
const cache=new WeakMap<FishingBook,{count:number;results:Map<string,Score>}>();
function score(book:FishingBook,metric:Ranking,species?:number,region?:Region):Score {
  const key=(region??'all')+':'+metric+':'+(species??'all');
  let memo=cache.get(book);
  if(!memo || memo.count!==book.entries.length){
    memo={count:book.entries.length,results:new Map()};
    cache.set(book,memo);
  }
  const saved=memo.results.get(key);
  if(saved)return saved;
  const result:Score={score:0},seen=new Set<number>();
  for(const c of book.entries){
    if(region && c.region!==region)continue;
    if(species!==undefined && c.species!==species)continue;
    switch(metric){
      case 'count':result.score++;break;
      case 'rare':if(c.rare)result.score++;break;
      case 'species':seen.add(c.species);result.score=seen.size;break;
      case 'weight':result.score+=c.pounds;break;
      default:{
        const value=metric==='biggest'?c.pounds:c.inches;
        if(value>result.score){result.score=value;result.species=c.species;}
      }
    }
  }
  result.score=Math.round(result.score*10)/10;
  memo.results.set(key,result);
  return result;
}

export function fishBoard(profiles:Record<string,AnglerProfile>,online:Iterable<AnglerProfile & {ownerKey:string}>,
  owner:string,metric:Ranking,species?:number,region?:Region):FishBoard{
  // Live books supersede the snapshot, including after a character reset.
  const players=new Map(Object.entries(profiles));
  for(const p of online)players.set(p.ownerKey,p);
  const all:RankRow[]=[];
  for(const [key,p] of players){
    if(!p.fishing?.entries.length)continue;
    const result=score(p.fishing,metric,species,region);
    if(result.score>0)all.push({rank:0,me:key===owner,name:p.name||'Angler',...result});
  }
  all.sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name));
  const rows:RankRow[]=[];
  for(const [i,row] of all.entries()){
    row.rank=i && all[i-1].score===row.score?all[i-1].rank:i+1;
    if(i<10||row.me)rows.push(row);
  }
  return {metric,species,region,rows,entrants:all.length};
}
