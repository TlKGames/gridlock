import { PhoneFishingLog, type Row } from './phoneFishingLog';
import { BAITS, LINES, REELS, RIGS, RODS, inventoryFor, type FishCommand, type FishView, type Tackle } from '../../shared/fishing';
const options={rod:RODS,reel:REELS,line:LINES,rig:RIGS,bait:BAITS};
type Slot=keyof typeof options;

export class ReelDeal {
  readonly log=new PhoneFishingLog(msg=>this.send(msg));
  receiveBoard(b:import('../../shared/fishingLog').FishBoard){return this.log.receiveBoard(b);}
  private view?:FishView;
  private rig?:Tackle;
  constructor(private send:(msg:FishCommand)=>void){}
  private fitting=false;
  open(afterEquip=false){
    this.log.reset();
    if(afterEquip&&this.fitting)this.log.go('setup');
    this.fitting=false;
    this.view=undefined;
    this.send({t:'fish',op:'setup'});
  }
  receive(v:FishView){
    this.view=v;
    if(this.log.page!=='log' || !this.rig)this.rig={depth:3,reel:0,rig:0,...v.tackle};
  }
  private slot:Slot='rod';
  equipRod?:(uid:number)=>void;
  get summary(){
    const v=this.view,t=this.rig;
    if(!v||!t)return 'Checking your tackle…';
    if(this.log.page==='pick')return 'Available gear first · Prices at Bait & Tackle';
    if(this.log.page!=='setup')return this.log.summary(v);
    if(v.deployed)return 'Line out · Retrieve before changing equipment.';
    if((v.hand??-1)<0)return 'Choose a rod for your main hand.';
    if(v.note)return v.note;
    const missing=inventoryFor(t).filter(it=>!(this.free(it.id)>0));
    if(missing.length)return 'Needed · '+missing.map(it=>it.name).join(', ');
    return this.changed()?'Unsaved setup · Save to equip':'Ready to cast · Hold left click, then release';
  }
  private free(id:string){return Math.max(0,(this.view!.available??this.view!.stock)[id]??0);}
  private changed(){
    const v=this.view!;
    return !v.configured||Object.keys(this.rig!).some(k=>this.rig![k as keyof Tackle]!==v.tackle[k as keyof Tackle]);
  }
  rows():Row[]{
    const v=this.view,t=this.rig;
    if(!v||!t)return [];
    const info=(id:string)=>{
      const n=v.stock[id]??0,free=this.free(id);
      return n+' owned'+(n>free?' · '+(n-free)+' in holders':'');
    };
    const open=(key:Slot)=>{this.slot=key;this.log.go('pick');};
    if(this.log.page==='pick'||(this.log.page==='setup'&&(v.hand??-1)<0)){
      const key=this.log.page==='setup'?'rod':this.slot;
      return options[key].map((it,i):Row=>{
        const uid=v.rods?.find(r=>r.model===i)?.uid;
        const equipped=key==='rod'?v.hand===i:v.configured&&v.tackle[key]===i;
        const canUse=key==='rod'?!!uid&&!!this.equipRod:this.free(it.id)>0;
        return {item:it.id,title:it.name,detail:info(it.id)+' · $'+it.price,
          state:equipped?'Equipped':!canUse?(v.stock[it.id]?'In use':'Shop'):key!=='rod'&&t[key]===i?'Selected':'Available',
          run:!canUse?undefined:()=>{
            if(key==='rod'){this.fitting=true;this.equipRod?.(uid!);return;}
            t[key]=i;
            if(key==='rig')t.bait=i===2?4:t.bait===4?BAITS.findIndex((a,j)=>j<4&&this.free(a.id)>0):t.bait;
            if(t.bait<0)t.bait=0;
            if(key==='bait' && (i===4 || t.rig===2))t.rig=i===4?2:this.free(RIGS[0].id)?0:1;
            v.note='';this.log.back();
          }};
      }).sort((a,b)=>Number(!!b.run)-Number(!!a.run));
    }
    if(this.log.page!=='setup')return this.log.rows(v);
    const rows:Row[]=[];
    for(const key of ['rod','reel','line','rig','bait'] as const){
      const it=options[key][t[key]??0];
      const label=key==='rod'?'Main hand':key==='bait'&&t.bait===4?'Lure':key[0].toUpperCase()+key.slice(1);
      const on=key==='rod'||v.configured&&t[key]===v.tackle[key];
      const missing=!v.deployed&&!this.free(it.id);
      rows.push({item:it.id,title:it.name,detail:label+' · '+info(it.id),state:missing?'Missing':on?'Equipped':'Selected',
        run:v.deployed?undefined:()=>open(key)});
    }
    if(!t.rig)rows.push({title:'Float depth · '+t.depth+' ft',detail:'Tap to adjust from 1 to 12 ft',run:v.deployed?undefined:()=>{t.depth=(t.depth??3)%12+1;v.note='';}});
    const missing=inventoryFor(t).some(it=>!this.free(it.id));
    if(!v.deployed)rows.push({title:missing?'Incomplete setup':'Save setup',detail:missing?'Check your bag or Bait & Tackle':'Apply to this rod model',state:missing?'Missing':'Apply',
      run:missing?undefined:()=>this.send({t:'fish',op:'saveRig',tackle:{...t}})});
    rows.push({title:'On the water',detail:'Hold left and release to cast. Left reels, right lifts. Wheel adjusts drag. R + wheel changes speed. Esc retrieves.'});
    return rows;
  }
}
