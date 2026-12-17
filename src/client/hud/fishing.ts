import { buyerAt,FISH,LOG_PAGE,RODS,type Catch,type FishCommand,type FishView,type LineState } from '../../shared/fishing';
import type { CityMap } from '../../shared/world/city';
import type { MenuContent, MenuModal, MenuRow } from './menuModal';
import { ReelView } from './reel';
import { ReelDeal } from './phoneReel';

const measures=(c:Catch)=>c.inches+' in · '+c.pounds+' lb'+(c.rare?' · Rare ×2':'')+(c.record?' · Record ×1.5':'');
const species=(c:Catch)=>FISH[c.species].name;
export class FishingPanel {
  reel?:ReelView;
  readonly app=new ReelDeal(msg=>this.send(msg));
  private uid?:number;
  equip(hand?:{id:string;u:number}){
    if(this.uid===hand?.u)return;
    this.uid=hand?.u;
    this.reel?.destroy();
    this.reel=undefined;
    const rod=RODS.findIndex(r=>r.id===hand?.id);
    if(rod>=0){
      this.reel=new ReelView(rod,this.send,this.notice);
      this.app.open(true);
    }
  }
  line(s:LineState){this.reel?.line(s);}
  private view?:FishView;
  private tab=0;
  private opened=false;
  private hour=-1;
  constructor(private pane:MenuModal,private send:(msg:FishCommand)=>void,private fleet:()=>void,
    private notice:(msg:string)=>void,private refresh:()=>void) {}
  near(map:CityMap,x:number,y:number){return buyerAt(map,x,y)?'Fish market':undefined;}

  clock(minutes:number) {
    const hour=Math.floor(minutes/60);
    if (this.opened && this.view?.market!==undefined && hour!==this.hour) this.send({t:'fish',op:'open'});
    this.hour=hour;
  }

  open() {
    this.tab=0;
    this.opened=true;
    this.view=undefined;

    this.pane.open(()=>this.menu());
    this.pane.onClose=()=>{this.opened=false;};
    this.send({t:'fish',op:'open'});
  }

  receive(view:FishView|null) {
    if(view?.setup){
      this.app.receive(view);
      if(this.reel && !this.reel.fishing && view.hand===this.reel.model)this.reel.tackle={...view.tackle};
      this.refresh();
      return;
    }
    this.reel?.reset();
    if (!this.opened) {if(view?.note)this.notice(view.note);return;}
    if(view?.market===undefined){this.pane.close();return;}
    this.view=view;
    this.pane.refresh();
  }
  private menu():MenuContent {
    const v=this.view,rows:MenuRow[]=[];
    const title='Fish market';
    if(!v)return {title,rows};
    const tabs=['Sell catch','Catch log','Records'].map((label,i)=>({label,active:this.tab===i,onClick:()=>{
      this.tab=i;
      if(i===1)this.send({t:'fish',op:'log',page:0});
      this.pane.refresh();
    }}));
    const hours=v.hours?'Fish market · '+v.hours:'No local fish buyer';
    if (this.tab===1) {
      for (const c of v.entries) rows.push({name:species(c),sub:'Day '+c.day+' · '+measures(c),fixed:c.released?'Released':c.sold?'Sold $'+c.price:'$'+c.price});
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
    {
      if (v.commercial) rows.push({name:'Commercial landing',sub:'Check cargo and settle crew shares',onClick:()=>{this.pane.close();this.fleet();}});
      if (!v.market) rows.push({name:'Market closed',sub:hours});
      if (!v.carried.length) rows.push({name:'No catch to sell',sub:'Bring your own tagged fish to the stalls.'});
      for (const c of v.carried) rows.push({name:'Sell '+species(c),sub:measures(c),price:'+$'+c.price,
        disabled:!v.market,onClick:()=>this.send({t:'fish',op:'sell',id:c.id})});
      return {title,subtitle:v.note || hours,tabs,rows};
    }
  }
}
