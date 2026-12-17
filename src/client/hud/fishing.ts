import { BAITS, buyerAt, castAt, FISH, LINES, LOG_PAGE, RODS, type Catch, type FishCommand, type FishView, type Tackle } from '../../shared/fishing';
import type { CityMap } from '../../shared/world/city';
import type { StaticWorld } from '../../shared/world/collision';
import type { MenuContent, MenuModal, MenuRow } from './menuModal';
import './fishing.css';

const measures=(c:Catch)=>c.inches+' in · '+c.pounds+' lb';
const species=(c:Catch)=>FISH[c.species].name;
const names=['Tackle','Catch log','Records'];

// The menu stays open through bite, reeling and netting. Only the server
// advances the line or changes the player's inventory and balance.
export class FishingPanel {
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
      this.opened=false;
      this.send({t:'fish',op:'close'});
    };
    this.send({t:'fish',op:'open'});
  }

  receive(view:FishView|null) {
    if (!this.opened) return;
    if (!view) { this.pane.close(); return; }
    this.view=view;
    this.tackle ??= {...view.tackle};
    this.pane.refresh();
  }

  private menu():MenuContent {
    const v=this.view, t=this.tackle;
    const rows:MenuRow[]=[];
    if (!v || !t) return {title:'Fishing',subtitle:'Checking the water…',rows};
    const action=(name:string,op:FishCommand['op'],sub?:string)=>rows.push({name,sub,onClick:()=>this.send({t:'fish',op})});
    const market=v.market!==undefined;
    if (v.phase!=='ready') {
      const fight=v.phase==='fight', bite=v.phase==='bite', net=v.phase==='net';
      if (bite) action('Set hook','strike');
      if (fight) {
        action('Reel in','reel','Gain line and increase tension');
        action('Ease line','ease','Let the fish run without breaking the line');
      }
      if (net) action('Net fish','net','Needs one empty inventory cell');
      action('Release and stop','release');
      const tension=v.tension ?? 0;
      const bar=fight || net ? '<div class="fish-meter"><i style="left:'+tension+'%"></i></div>' : '';
      const label=fight || net ? 'Line tension '+tension+'% · '+v.distance+' m to net' : bite ? 'Bite!' : 'Line out';
      return {title:label,subtitle:v.note,rows,html:'<div class="fish-water '+v.phase+'"><i></i></div>'+bar};
    }
    const tabs=names.map((name,i)=>({label:i===0 && market?'Sell catch':name,active:this.tab===i,onClick:()=>{
      this.tab=i;
      if (i===1) this.send({t:'fish',op:'log',page:0});
      this.pane.refresh();
    }}));
    const title=market?'Fish market':'Shore fishing';
    const hours=v.hours?'Fish market · '+v.hours:'No local fish buyer';
    if (this.tab===1) {
      for (const c of v.entries) rows.push({name:species(c),sub:'Day '+c.day+' · '+measures(c),fixed:c.sold?'Sold $'+c.price:'$'+c.price});
      if (!v.total) rows.push({name:'No catches yet',sub:'Net a fish to record it here.'});
      if (v.page>0) rows.push({name:'Newer catches',onClick:()=>this.send({t:'fish',op:'log',page:v.page-1})});
      if ((v.page+1)*LOG_PAGE<v.total) rows.push({name:'Older catches',onClick:()=>this.send({t:'fish',op:'log',page:v.page+1})});
      return {title,subtitle:v.total+' landed in this world',tabs,rows};
    }
    if (this.tab===2) {
      for (const [i,f] of FISH.entries()) {
        const best=v.best.find(c=>c.species===i);
        rows.push({name:f.name,sub:i<2?'Fresh water':'Salt water',fixed:best?measures(best):'Uncaught'});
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
    const choice=(key:keyof Tackle,name:string,options:string[],sub:string)=>rows.push({name,sub,
      value:{kind:'select',text:options[t[key]],step:d=>{t[key]=(t[key]+d+options.length)%options.length;}}});
    rows.push({name:'Cast line',sub:'Free tackle · Keep one inventory cell open',onClick:()=>this.send({t:'fish',op:'cast',tackle:{...t}})});
    choice('rod','Rod',RODS,t.rod?'Longer cast, larger fish':'Easier tension control');
    choice('line','Line',LINES,t.line?'Stronger, slower bites':'Quick bites, higher tension');
    choice('bait','Bait',BAITS,['Fast in fresh water','Fast in salt water','Attracts bigger fish'][t.bait]);
    rows.push({name:hours,sub:v.hours?'Sell your catch at the fish market map pin.':'Keep your catch and records here.'});
    return {title,subtitle:v.note || (v.water==='salt'?'Salt water':'Fresh water'),tabs,rows};
  }
}
