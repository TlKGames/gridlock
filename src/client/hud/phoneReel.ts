import { FISH, LOG_PAGE, BAITS, LINES, REELS, RIGS, RODS, inventoryFor, type FishCommand, type FishView, type Tackle, community } from '../../shared/fishing';
import { REGIONS } from '../../shared/regions';

interface Row {title:string; detail:string; run?:()=>void}
export class ReelDeal {
  private view?:FishView;
  private rig?:Tackle;
  constructor(private send:(msg:FishCommand)=>void){}
  open(){
    this.view=undefined;
    this.send({t:'fish',op:'setup'});
  }
  receive(v:FishView){
    this.view=v;
    this.rig={depth:3,reel:0,rig:0,...v.tackle};
  }
  get summary(){
    const v=this.view;
    if(!v)return 'Checking your tackle…';
    if((v.hand??-1)<0)return 'Open Bag and equip a rod in Main hand. Buy gear at Bait & Tackle.';
    return v.note || 'Tap a row to change it. Save, put the phone away and face the water.';
  }
  rows():Row[]{
    const v=this.view,t=this.rig;
    if(!v||!t)return [];
    const rows:Row[]=[];
    if((v.hand??-1)>=0){
      rows.push({title:RODS[t.rod].name,detail:'Main hand · Change rods in Bag'});
      const choice=(key:'reel'|'line'|'rig'|'bait',title:string,items:typeof BAITS)=>{
        const it=items[t[key]!]??items[0];
        rows.push({title:title+' · '+it.name,detail:(v.stock[it.id]||0)+' carried',run:()=>{
          t[key]=((t[key]??0)+1)%items.length;
          if(key==='rig')t.bait=t.rig===2?4:t.bait===4?0:t.bait;
          if(key==='bait' && (t.bait===4 || t.rig===2))t.rig=t.bait===4?2:0;
          v.note='';
        }});
      };
      choice('reel','Reel',REELS);
      choice('line','Line',LINES);
      choice('rig','Rig',RIGS);
      choice('bait',t.bait===4?'Lure':'Bait',BAITS);
      if(!t.rig)rows.push({title:'Float depth · '+t.depth+' ft',detail:'Tap to change from 1 to 12 ft',run:()=>{t.depth=(t.depth??3)%12+1;v.note='';}});
      const missing=inventoryFor(t).find(it=>!v.stock[it.id]);
      rows.push({title:missing?'Missing '+missing.name:'Save setup',detail:missing?'Visit Bait & Tackle':'Use this setup for this rod model',
        run:missing?undefined:()=>this.send({t:'fish',op:'saveRig',tackle:{...t}})});
      rows.push({title:'On the water',detail:'Hold left click and release to cast. Left reels, right lifts. Wheel adjusts drag. R + wheel changes retrieve speed. Esc retrieves.'});
    }
    if(v.kind){
      rows.push({title:REGIONS[v.region].name+' · '+v.temp+'°F',detail:'Local field guide'});
      for(const {f} of community(v.region,v.kind,v.river))rows.push({title:f.name,detail:f.food.map(i=>BAITS[i].name).join(', ')+' · '+f.depth+' ft'});
    }
    if(v.total){
      rows.push({title:'Catch log',detail:v.total+' kept in this world'});
      for(const c of v.entries)rows.push({title:FISH[c.species].name+' · '+c.pounds+' lb',
        detail:c.inches+' in · '+(c.sold?'Sold ':'')+'$'+c.price+(c.record?' · Record':'')+(c.rare?' · Rare':'')});
      const page=(title:string,n:number)=>rows.push({title,detail:'Page '+(n+1),run:()=>this.send({t:'fish',op:'setup',page:n})});
      if(v.page)page('Newer catches',v.page-1);
      if((v.page+1)*LOG_PAGE<v.total)page('Older catches',v.page+1);
    }
    return rows;
  }
}
