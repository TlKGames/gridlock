import {SIDEWALK_W} from './cityTypes';
import type {CityMap} from './city';
import type {City,Segment} from './cityTypes';
import type {Rect} from '../math';
import {Alignment} from './alignment';
import {LEVEL_BAND,MAX_FLOORS} from './levels';

// The saved grid is the survey plan. Roads bend inside their right of way,
// with the offset returning to zero at crossings and at the lot boundary.
type Point={x:number;y:number};
const TILE=64, BLEND=8.7;
const key=(x:number,y:number)=>Math.floor(x/TILE)+65536*Math.floor(y/TILE);
function index<T>(cells:Map<number,T[]>,item:T,r:Rect){
  for(let i=Math.floor(r.x0/TILE);i<=Math.floor(r.x1/TILE);i++)
    for(let j=Math.floor(r.y0/TILE);j<=Math.floor(r.y1/TILE);j++){
      const k=i+65536*j;
      if(!cells.has(k))cells.set(k,[]);
      cells.get(k)!.push(item);
    }
}
export class Bend {
  readonly offsets:number[]=[];
  readonly bounds:Rect;
  readonly step:number;
  constructor(readonly seg:Segment,readonly horizontal:boolean,readonly start:number,
    readonly end:number,readonly center:number,readonly half:number,readonly bow:number){
    const edge=half+3;
    this.bounds=horizontal?{x0:start,x1:end,y0:center-edge,y1:center+edge}:
      {y0:start,y1:end,x0:center-edge,x1:center+edge};
    const n=Math.ceil((end-start)/4)*2, mid=(start+end)/2;
    this.step=(end-start)/n;
    const leg=(mid-start)/3;
    const profile=new Alignment([start,start+leg,mid-leg,mid,mid+leg,end-leg,end].map((x,i)=>
      ({x,y:i>=2&&i<=4?bow:0,z:0})),.25);
    // Use stationing along the original axis so both ends stay pinned.
    for(let i=0;i<=n;i++){
      const at=start+i*this.step;
      let lo=0,hi=profile.length;
      for(let j=0;j<18;j++){
        const m=(lo+hi)/2;
        if(profile.at(m).x<at)lo=m;else hi=m;
      }
      this.offsets.push(i===0||i===n?0:profile.at((lo+hi)/2).y);
    }
  }
  offset(a:number){
    if(a<=this.start||a>=this.end)return 0;
    const u=(a-this.start)/this.step,i=Math.min(Math.floor(u),this.offsets.length-2);
    return this.offsets[i]+(this.offsets[i+1]-this.offsets[i])*(u-i);
  }
  shift(x:number,y:number,inverse:boolean){
    const lateral=(this.horizontal?y:x)-this.center;
    if(Math.abs(lateral)>=this.half+3)return 0;
    const d=this.offset(this.horizontal?x:y);
    if(!d)return 0;
    const side=Math.sign(inverse?lateral-d:lateral);
    const width=inverse?3-side*d:3;
    return (inverse?-d:d)*Math.min(1,(this.half+3-side*lateral)/width);
  }
}
interface Pad extends Rect {height:number;block:number}
const fields=new WeakMap<City,DistrictRelief>();
export const reliefOf=(city:City)=>fields.get(city);
export class DistrictRelief {
  readonly pads:Pad[]=[];
  readonly bends=new Map<number,Bend>();
  private terrain=new Map<number,Pad[]>();
  private roads=new Map<number,Bend[]>();
  constructor(map:CityMap){
    const c=map.city;
    const home=new Set<number>();
    // Expand continuous residential areas. Exclude special sites and the
    // railway, preserving headroom and fixed service entrances.
    for(const b of c.blocks){
      const r=b.rect;
      if(b.court||!b.lots.length||!b.lots.every(id=>c.lots[id].use==='yard')||
        c.ways.some(w=>w.axis==='v'?w.pos>r.x0-14&&w.pos<r.x1+14:w.pos>r.y0-14&&w.pos<r.y1+14))continue;
      home.add(b.id);
    }
    const edge=(v:number,lines:City['xs'],sign:number)=>lines.find(l=>Math.abs(l.pos+sign*l.width/2-v)<.01);
    for(const b of c.blocks){
      if(!home.has(b.id))continue;
      const r=b.rect;
      const l=edge(r.x0,c.xs,1),right=edge(r.x1,c.xs,-1),t=edge(r.y0,c.ys,1),bottom=edge(r.y1,c.ys,-1);
      if(!l||!right||!t||!bottom||Math.min(l.width,right.width,t.width,bottom.width)<12)continue;
      if(map.river&&bottom.pos+BLEND+SIDEWALK_W>map.river.y0&&t.pos-BLEND-SIDEWALK_W<map.river.y1)continue;
      if(c.inland?.some(a=>a.x0<r.x1+12&&a.x1>r.x0-12&&a.y0<r.y1+12&&a.y1>r.y0-12))continue;
      const x=(r.x0+r.x1)/2,y=(r.y0+r.y1)/2;
      const height=1.06+.42*Math.cos(x*.011+c.seed)*Math.sin(y*.015-c.seed);
      const p={x0:l.pos,x1:right.pos,y0:t.pos,y1:bottom.pos,height,block:b.id};
      this.pads.push(p);
      index(this.terrain,p,{x0:p.x0-BLEND,x1:p.x1+BLEND,y0:p.y0-BLEND,y1:p.y1+BLEND});
    }
    for(const s of c.segs){
      if(s.alley||s.trail||s.parking)continue;
      const h=s.axis==='h',center=h?s.y0:s.x0;
      let start=(h?s.x0:s.y0)+16,end=(h?s.x1:s.y1)-16;
      if(s.bridge){
        const b=c.bridges.find(b=>Math.abs(center-(b.x0+b.x1)/2)<.01);
        if(!b||h||b===c.bridges[0]||b===c.bridges[c.bridges.length-1])continue;
        start=b.y0;end=b.y1;
      }else{
        if(end-start<64||s.width<14)continue;
        const flank=(a:number,side:number)=>map.blockAt(h?a:center+side*10,h?center+side*10:a);
        if(![-1,1].every(side=>[start,(start+end)/2,end].every(a=>home.has(flank(a,side)?.id??-1))))continue;
      }
      const bow=(s.id%2?1:-1)*Math.min(1.55,(end-start)*.024);
      const bend=new Bend(s,h,start,end,center,s.width/2,bow);
      this.bends.set(s.id,bend);index(this.roads,bend,bend.bounds);
    }
    fields.set(c,this);
  }
  bridgeAt(center:number){
    for(const b of this.bends.values())if(b.seg.bridge&&Math.abs(b.center-center)<.01)return b;
  }
  // A box filter over neighboring pad rectangles gives a level plane under
  // every home and a continuous grade across adjoining streets, including T's.
  height(x:number,y:number){
    if(x>=LEVEL_BAND){
      if(x>=(MAX_FLOORS+1)*LEVEL_BAND)return 0;
      x%=LEVEL_BAND;
    }
    const pads=this.terrain.get(key(x,y));
    if(!pads)return 0;
    let z=0;
    for(const p of pads){
      const dx=Math.min(x-p.x0,p.x1-x),dy=Math.min(y-p.y0,p.y1-y);
      if(dx<=-BLEND||dy<=-BLEND)continue;
      z+=p.height*Math.min(1,.5+dx/(2*BLEND))*Math.min(1,.5+dy/(2*BLEND));
    }
    return z;
  }
  transform(x:number,y:number,inverse=false):Point|undefined{
    const roads=this.roads.get(key(x,y));
    if(roads)for(const b of roads){
      const v=b.shift(x,y,inverse);
      if(v)return b.horizontal?{x,y:y+v}:{x:x+v,y};
    }
  }
  cuts(x:number,y:number,size:number,xs:Set<number>,ys:Set<number>){
    for(const p of this.terrain.get(key(x,y))??[]){
      for(const d of [-BLEND,-BLEND/2,0,BLEND/2,BLEND]){
        xs.add(p.x0+d);xs.add(p.x1+d);ys.add(p.y0+d);ys.add(p.y1+d);
      }
    }
    for(const b of this.roads.get(key(x,y))??[]){
      const along=b.horizontal?xs:ys,across=b.horizontal?ys:xs;
      for(let i=0;i<b.offsets.length;i++)along.add(b.start+i*b.step);
      for(const d of [-1,1]){across.add(b.center+d*b.half);across.add(b.center+d*(b.half+3));}
    }
  }
}
