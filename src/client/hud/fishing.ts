import { inventoryFor, community, habitat, REELS, RIGS, type LineState, BAITS, buyerAt, castAt, FISH, LINES, LOG_PAGE, RODS, type Catch, type FishCommand, type FishView, type Tackle } from '../../shared/fishing';
import type { CityMap } from '../../shared/world/city';
import type { StaticWorld } from '../../shared/world/collision';
import type { MenuContent, MenuModal, MenuRow } from './menuModal';
import { REGIONS } from '../../shared/regions';
import { WATER } from '../../shared/world/waterways';
import { ReelView } from './reel';
import './fishing.css';

const measures=(c:Catch)=>c.inches+' in · '+c.pounds+' lb'+(c.rare?' · Rare ×2':'')+(c.record?' · Record ×1.5':'');
const species=(c:Catch)=>FISH[c.species].name;
const names=['Tackle','Catch log','Records','Field guide'];

// The menu stays open through bite, reeling and netting. Only the server
// advances the line or changes the player's inventory and balance.
export class FishingPanel {
  reel?:ReelView;
  private landed?:Catch;
  line(s:LineState){
    if(!this.reel)return;
    if(s.fish){
      this.reset();
      this.landed=s.fish;
      this.pane.refresh();
    } else this.reel.line(s);
  }
  private reset(){
    this.reel?.destroy();
    this.reel=undefined;
    this.landed=undefined;
  }
  private view?:FishView;
  private tab=0;
  private opened=false;
  private tackle?:Tackle;
  private lastX=Infinity;
  private lastY=Infinity;
  private nearby?:string;
  private hour=-1;

  constructor(private pane:MenuModal,private send:(msg:FishCommand)=>void,private fleet:()=>void) {}

  near(map:CityMap,world:StaticWorld,x:number,y:number) {
    if (Math.hypot(this.lastX-x,this.lastY-y)>.35) {
      this.lastX=x; this.lastY=y;
      this.nearby=buyerAt(map,x,y) ? 'Fish market' : castAt(map,world,x,y) ? 'Fish from shore' : undefined;
    }
    return this.nearby;
  }

  clock(minutes:number) {
    const hour=Math.floor(minutes/60);
    if (this.opened && this.view?.market!==undefined && hour!==this.hour) this.send({t:'fish',op:'open'});
    this.hour=hour;
  }

  open() {
    this.tab=0;
    this.opened=true;
    this.view=undefined;
    this.tackle=undefined;
    this.pane.open(()=>this.menu());
    this.pane.onClose=()=>{
      this.reset();this.opened=false;
      this.send({t:'fish',op:'close'});
    };
    this.send({t:'fish',op:'open'});
  }

  receive(view:FishView|null) {
    if (!this.opened) return;
    if (!view) { this.pane.close(); return; }
    this.reset();this.view=view;
    this.tackle ??= {depth:3,rig:0,reel:0,...view.tackle};
    this.pane.refresh();
  }

  private menu():MenuContent {
    const v=this.view, t=this.tackle;
    const rows:MenuRow[]=[];
    if (!v || !t) return {title:'Fishing',subtitle:'Checking the water…',rows};
    const action=(name:string,op:FishCommand['op'],sub?:string)=>rows.push({name,sub,onClick:()=>this.send({t:'fish',op})});
    const market=v.market!==undefined;
    if(this.reel)return {title:'Fishing',rows};
    if(this.landed){
      action('Keep catch','keep','Market value $'+this.landed.price);
      action('Release','release');
      return {title:species(this.landed),subtitle:measures(this.landed),rows};
    }
    const region=REGIONS[v.region].name,kind=habitat(v.region,v.kind??'ocean');
    const mixing=v.river!==undefined && v.river>.02 && v.river<.98;
    const water=region+' · '+(mixing?(habitat(v.region,'ocean')==='lake'?'River delta':'Brackish estuary'):WATER[kind].name)+' · '+v.temp+'°F';
    if(this.tab===3 && !market){
      for(const {f} of community(v.region,v.kind!,v.river).sort((a,b)=>b.weight-a.weight))rows.push({name:f.name+(f.rare?' ★':''),
        sub:f.food.map(i=>BAITS[i].name).join(', '),fixed:f.light+' · '+f.depth+' ft · '+f.temp+'°F'});
    }
    const tabs=names.slice(0,market?3:4).map((name,i)=>({label:i===0 && market?'Sell catch':name,active:this.tab===i,onClick:()=>{
      this.tab=i;
      if (i===1) this.send({t:'fish',op:'log',page:0});
      this.pane.refresh();
    }}));
    if(this.tab===3)return {title:'Field guide',subtitle:water,tabs,rows};
    const title=market?'Fish market':'Shore fishing';
    const hours=v.hours?'Fish market · '+v.hours:'No local fish buyer';
    if (this.tab===1) {
      for (const c of v.entries) rows.push({name:species(c),sub:'Day '+c.day+' · '+measures(c),fixed:c.sold?'Sold $'+c.price:'$'+c.price});
      if (!v.total) rows.push({name:'No catches yet',sub:'Keep a fish to record it here.'});
      if (v.page>0) rows.push({name:'Newer catches',onClick:()=>this.send({t:'fish',op:'log',page:v.page-1})});
      if ((v.page+1)*LOG_PAGE<v.total) rows.push({name:'Older catches',onClick:()=>this.send({t:'fish',op:'log',page:v.page+1})});
      return {title,subtitle:v.total+' landed in this world',tabs,rows};
    }
    if (this.tab===2) {
      for (const [i,f] of FISH.entries()) {
        const best=v.best.find(c=>c.species===i);
        rows.push({name:f.name,sub:f.waters.join(' · '),fixed:best?measures(best):'Uncaught'});
      }
      return {title,subtitle:'Personal bests in this world',tabs,rows};
    }
    if (market) {
      if (v.commercial) rows.push({name:'Commercial landing',sub:'Check cargo and settle crew shares',onClick:()=>{this.pane.close();this.fleet();}});
      if (!v.market) rows.push({name:'Market closed',sub:hours});
      if (!v.carried.length) rows.push({name:'No catch to sell',sub:'Bring your own tagged fish to the stalls.'});
      for (const c of v.carried) rows.push({name:'Sell '+species(c),sub:measures(c),price:'+$'+c.price,
        disabled:!v.market,onClick:()=>this.send({t:'fish',op:'sell',id:c.id})});
      return {title,subtitle:v.note || hours,tabs,rows};
    }
    const choice=(key:keyof Tackle,name:string,options:typeof BAITS)=>{
      const it=options[t[key]!];
      rows.push({name,sub:(v.stock[it.id]??0)+' carried · $'+it.price,
        value:{kind:'select',text:it.name,step:d=>{t[key]=(t[key]!+d+options.length)%options.length;}}});
    };
    const missing=inventoryFor(t).filter(it=>!v.stock[it.id]);
    const error=missing.length?'Buy '+missing[0].name+' at Bait & Tackle':(t.rig===2)!==(t.bait===4)?'Pair the spoon with the snap swivel':'';
    rows.push({name:'Take rod',sub:error||'Hold to cast · Keep one cell free',disabled:!!error,onClick:()=>{
      this.reel=new ReelView(this.pane.el,v.bearing,{...t},this.send);
      this.pane.refresh();
    }});
    choice('rod','Rod',RODS);
    choice('reel','Reel',REELS);
    choice('line','Line',LINES);
    choice('rig','Rig',RIGS);
    choice('bait','Bait or lure',BAITS);
    if(!t.rig)rows.push({name:'Float depth',value:{kind:'select',text:t.depth+' ft',step:d=>{t.depth=1+(t.depth!+11+d)%12;}}});
    rows.push({name:hours,sub:'Bait is spent on each cast. Spoons are reusable.'});
    return {title,subtitle:v.note||water,tabs,rows};
  }
}
