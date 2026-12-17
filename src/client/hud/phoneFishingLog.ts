import { affinity, coverNames, flowName, habitatProfile } from '../../shared/fishHabitat';
import { WATER,type WaterKind } from '../../shared/world/waterways';
import { ROD_SLOTS } from '../../shared/gearGrid';
import { FISH, BAITS, LINES, REELS, RODS, RIGS, LOG_PAGE, community, speciesHere, habitat, type Catch, type FishCommand, type FishView } from '../../shared/fishing';
import { RANKINGS, type FishBoard, type Ranking } from '../../shared/fishingLog';
import { REGIONS } from '../../shared/regions';

export interface Row {item?:string;fish?:number;large?:boolean;state?:string;title:string; detail:string; run?:()=>void}
const lb=(n:number)=>Number(n.toFixed(1))+' lb';
const size=(c:Catch)=>lb(c.pounds)+' · '+c.inches+' in';
const outcome=(c:Catch)=>c.released?'Released':c.sold?'Sold for $'+c.price:'Kept · $'+c.price;
function when(c:Catch){
  const m=c.minute;
  if(m===undefined)return 'Day '+c.day;
  return 'Day '+c.day+' · '+(Math.floor(m/60)%12||12)+':'+String(m%60).padStart(2,'0')+(m<720?' AM':' PM');
}
type Page='local'|'pick'|'holders'|'home'|'setup'|'log'|'catch'|'species'|'profile'|'stats'|'leaders'|'rank';
const titles:Record<Page,string>={local:'Regional guide',pick:'Choose tackle',holders:'Rod holders',home:'Reel Deal',setup:'Rod setup',log:'Catch log',catch:'Catch details',
  species:'Species checklist',profile:'Species guide',stats:'My statistics',leaders:'Server leaderboard',rank:'Server standings'};

const kinds=Object.keys(WATER) as WaterKind[];
const habitats=(v:FishView,f:typeof FISH[number])=>kinds.filter(k=>speciesHere(v.region,k,f.pelagic).includes(f));
export const localFish=(v:FishView)=>FISH.filter(f=>habitats(v,f).length);
export class PhoneFishingLog {
  holderLabel:(slot:number)=>string=()=>'Empty';
  useHolder=(slot:number)=>this.send({t:'fish',op:'holder',slot});
  page:Page='home';
  private stack:Page[]=[];
  private filter=0;
  private species=0;
  private selected?:Catch;
  private metric:Ranking='biggest';
  private target?:number;
  private regional=false;
  private board?:FishBoard;
  constructor(private send:(msg:FishCommand)=>void){}
  get title(){return titles[this.page];}
  reset(){this.stack=[];this.page='home';this.filter=0;}
  back(){
    const p=this.stack.pop();
    if(!p)return false;
    this.page=p;
    return true;
  }
  go(page:Page){
    this.stack.push(this.page);
    this.page=page;
  }
  private rank(metric:Ranking,species?:number,regional=false){
    this.regional=regional;
    if(this.page!=='rank')this.go('rank');
    this.board=undefined;
    this.metric=metric;
    this.target=species;
    this.send({t:'fish',op:'board',metric,species,regional});
  }
  receiveBoard(b:FishBoard){
    if(this.page!=='rank'||b.metric!==this.metric||b.species!==this.target||!!b.region!==this.regional)return false;
    this.board=b;
    return true;
  }
  summary(v:FishView){
    const count=v.best.length;
    switch(this.page){
      case 'local':return REGIONS[v.region].name+' · '+localFish(v).length+' species'+(v.kind?' · '+v.temp+'°F nearby':'');
      case 'home':return v.total+' landed · '+count+'/'+FISH.length+' species · '+REGIONS[v.region].name;
      case 'holders':return 'Cast a float or bottom rig, then select a holder. Select it again nearby to take the rod. Stop your boat before casting.';
      case 'log':return v.total?'Newest first · Page '+(v.page+1)+' of '+Math.ceil(v.total/LOG_PAGE):'Land a fish to start your log. Released fish count too.';
      case 'species':return count+' caught · '+(FISH.length-count)+' still to catch';
      case 'stats':return 'Your rod catches in this world, including releases.';
      case 'leaders':
        return 'All anglers in this world, including offline players. Select a species in the checklist for its standings.';
      case 'rank':return (this.target===undefined?RANKINGS[this.metric]:FISH[this.target].name+' · Heaviest')+' · '+(this.board?this.board.entrants+' ranked':'Loading…');
      case 'profile':return REGIONS[v.region].name+' · '+(v.stats?.[this.species]?'Caught':'Uncaught');
      case 'catch':return FISH[this.selected!.species].name+' · '+size(this.selected!);
      default:return '';
    }
  }
  rows(v:FishView):Row[]{
    const rows:Row[]=[];
    const add=(title:string,detail:string,run?:()=>void)=>rows.push({title,detail,run});
    const stats=v.stats??{};
    const inspect=(c:Catch)=>{this.selected=c;this.go('catch');};
    const species=(i:number)=>{this.species=i;this.go('profile');};
    switch(this.page){
      case 'home':
        add('Rod setup',(v.hand??-1)<0?'Equip a rod in Bag':RODS[v.hand!].name,()=>this.go('setup'));
        if((v.hand??-1)>=0)rows.at(-1)!.item=RODS[v.hand!].id;
        const local=localFish(v);
        add('Regional guide',REGIONS[v.region].name+' · '+local.length+' species'+(v.tide?' · '+v.tide:''),()=>this.go('local'));
        if(local.length)rows.at(-1)!.fish=FISH.indexOf(local[0]);
        add('Rod holders','Three lines on shore, piers or stopped boats',()=>this.go('holders'));
        add('Catch log',v.total?v.total+' catches · View details':'No catches yet',()=>this.go('log'));
        add('Species checklist',v.best.length+' of '+FISH.length+' caught',()=>this.go('species'));
        add('My statistics','Personal records, weight and sales',()=>this.go('stats'));
        add('Server leaderboard','Compare catches with other anglers',()=>this.go('leaders'));
        break;
      case 'holders':
        ROD_SLOTS.forEach((_,i)=>add('Holder '+(i+1),this.holderLabel(i),()=>this.useHolder(i)));
        break;
      case 'log':
        for(const c of v.entries){add(FISH[c.species].name+' · '+size(c),when(c)+' · '+outcome(c)+(c.rare?' · Rare':''),()=>inspect(c));rows.at(-1)!.fish=c.species;}
        for(const [delta,label] of [[-1,'Newer catches'],[1,'Older catches']] as const){
          const page=v.page+delta;
          if(page>=0 && page*LOG_PAGE<v.total)add(label,'Page '+(page+1),()=>this.send({t:'fish',op:'setup',page}));
        }
        break;
      case 'catch':{
        const c=this.selected!,t=c.setup;
        rows.push({title:FISH[c.species].name,detail:size(c),fish:c.species,large:true});
        add(when(c),outcome(c)+(c.rare?' · Rare':'')+(c.record?' · Personal record at landing':''));
        if(c.region && c.kind)add(REGIONS[c.region].name,(FISH[c.species].pelagic?'Open ocean':habitat(c.region,c.kind))+(c.feet===undefined?'':' · '+c.feet+' ft of water at hook-up'));
        if(c.cover && c.flow!==undefined)add(coverNames[c.cover],flowName(c.flow)+' current · Hook at '+c.hookFeet+' ft');
        if(c.temp!==undefined)add('Conditions',c.temp+'°F water · '+c.weather);
        if(t){
          add(RODS[t.rod].name,REELS[t.reel??0].name+' · '+LINES[t.line].name);
          add(RIGS[t.rig??0].name,BAITS[t.bait].name+(t.rig===0?' · float set to '+t.depth+' ft':''));
        }else add('Earlier catch','Tackle details were not recorded.');
        if(this.stack.at(-1)!=='profile')add('Species guide','Your record and server standings',()=>species(c.species));
        break;
      }
      case 'local':{
        const r=v.reading;
        if(r)add(r.deep?'Open ocean':'Nearby water',coverNames[r.cover]+' · '+flowName(r.flow)+' current · '+r.feet+' ft · '+r.temp+'°F');
        const near=v.kind?community(v.region,v.kind,v.river,r?.deep).map(o=>o.f):[];
        const fit=(f:typeof FISH[number])=>near.includes(f)?(r?affinity(f.id,r):1):0;
        for(const f of localFish(v).sort((a,b)=>fit(b)-fit(a))){
          const i=FISH.indexOf(f);
          add(f.name,(stats[i]?stats[i].count+' caught':'Uncaught')+' · '+(fit(f)>1.2?'Good cover · ':near.includes(f)?'Nearby · ':'')+(f.pelagic?'Open ocean':habitats(v,f).map(k=>WATER[k].name).join(', ')),()=>species(i));
          rows.at(-1)!.fish=i;
        }
        break;
      }
      case 'species':
        add('Show · '+['All species','Caught','Uncaught'][this.filter],'Tap to change filter',()=>{this.filter=(this.filter+1)%3;});
        FISH.forEach((f,i)=>{
          const s=stats[i];
          if(this.filter===1&&!s||this.filter===2&&s)return;
          add(f.name,s?s.count+' caught · Best '+lb(v.best.find(c=>c.species===i)!.pounds):
            'Uncaught · '+(f.regions.length&&!f.regions.includes(v.region)?'Outside this region':f.waters.join(', ')),()=>species(i));
          rows.at(-1)!.fish=i;
        });
        break;
      case 'profile':{
        const i=this.species,f=FISH[i],s=stats[i],best=v.best.find(c=>c.species===i);
        const places=habitats(v,f);
        rows.push({title:f.name,detail:f.min+'–'+f.max+' in · '+(f.rare?'Rare · ':'')+(stats[i]?'Caught':'Uncaught'),fish:i,large:true});
        if(f.pelagic){
          add('Where to fish',places.length?'Stop when Open ocean appears.':'Outside this region');
          add('Heavy tackle','Heavy surf rod · 5000 reel · 50 lb braid');
          add('Landing a fish','Leave 5×2 free. Follow the mainland bearing home.');
        }else add('Where to fish',places.map(k=>WATER[k].name).join(' · ')||'Outside this region');
        const p=habitatProfile(f.id);
        add('Look for',coverNames[p.cover]+' · '+flowName(p.flow)+' current');
        if(f.food.includes(4))add('Silver spoon',(f.pelagic?p.speed*REELS[0].speed/REELS[1].speed:p.speed).toFixed(1)+'× on a '+(f.pelagic?'5000':'2500')+' reel · '+(f.run==='dive'?'Pause to let it sink.':'Lift briefly to make it dart.'));
        add('How to fish', (!f.pelagic&&f.depth>8?'Try a Carolina rig in '+f.depth+' ft of water.':'Set a slip float to '+f.depth+' ft.')+' Use '+BAITS[f.food[0]].name.toLowerCase()+'.'+(f.food.includes(4)?' Or retrieve a silver spoon.':''));
        if(best&&s){
          add('Personal best · '+size(best),when(best),()=>inspect(best));
          add(s.count+' caught · '+s.released+' released',lb(s.pounds)+' total · Longest '+s.longest+' in · '+s.rare+' rare');
        }else add('Uncaught','Try '+f.light+' around '+f.depth+' ft.');
        add('Regional records',REGIONS[v.region].name+' · Heaviest '+f.name,()=>this.rank('biggest',i,true));
        add('Server records','Heaviest '+f.name,()=>this.rank('biggest',i));
        add('Habitat',f.waters.join(', ')+' · '+(f.regions.map(k=>REGIONS[k].name).join(', ')||'All regions'));
        add('Preferred bait',f.food.map(k=>BAITS[k].name).join(', '));
        add('Feeding conditions',(f.light==='twilight'?'Dawn or dusk':f.light==='day'?'Daylight':'After dark')+' · '+f.temp+'°F · '+f.depth+' ft');
        break;
      }
      case 'stats':{
        const sum=Object.values(stats).reduce((a,s)=>({pounds:a.pounds+s.pounds,rare:a.rare+s.rare,
          released:a.released+s.released,earned:a.earned+s.earned,longest:Math.max(a.longest,s.longest)}),
          {pounds:0,rare:0,released:0,earned:0,longest:0});
        add(v.total+' landed',v.total-sum.released+' kept · '+sum.released+' released · '+sum.rare+' rare');
        add(lb(sum.pounds)+' total',lb(sum.pounds/(v.total||1))+' average · Longest '+sum.longest+' in');
        add('Fish market earnings','$'+sum.earned.toLocaleString('en-US')+' from sales');
        for(const c of [...v.best].sort((a,b)=>b.pounds-a.pounds))add(FISH[c.species].name,size(c),()=>inspect(c));
        break;
      }
      case 'leaders':
        add('Regional records',REGIONS[v.region].name+' · Heaviest fish',()=>this.rank('biggest',undefined,true));
        for(const key of Object.keys(RANKINGS) as Ranking[])add(RANKINGS[key],'Top 10 and your rank',()=>this.rank(key));
        break;
      case 'rank':{
        const b=this.board;
        if(b?.region)add(REGIONS[b.region].name,'Catches in this region on this server');
        if(b){
          for(const r of b.rows){
            const score=b.metric==='biggest'||b.metric==='weight'?lb(r.score):r.score+(b.metric==='longest'?' in':'');
            add('#'+r.rank+' · '+r.name+(r.me?' (you)':''),score+(r.species===undefined?'':' · '+FISH[r.species].name));
          }
          if(!b.rows.some(r=>r.me))add('Unranked','No qualifying catches yet.');
          add('Refresh standings','Current world',()=>this.rank(this.metric,this.target,this.regional));
        }
      }
    }
    return rows;
  }
}
