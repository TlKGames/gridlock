import { MountainGrades, GRID } from './mountainGrades';
import { ZONES } from '../packs';
import {SIDEWALK_W} from './cityTypes';
import type {CityMap} from './city';
import type {City,Segment} from './cityTypes';
import type {Rect} from '../math';
import {LAND0,MAP_W,MAP_H} from './worldSpec';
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
    readonly end:number,readonly center:number,readonly half:number,readonly bow:number,sCurve=false){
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
      // Longer streets can reverse curvature without moving junctions or lot entrances.
      const u=i/n;
      const curve=sCurve ? bow*Math.sin(2*Math.PI*u)*Math.sin(Math.PI*u)**2 : profile.at((lo+hi)/2).y;
      this.offsets.push(i===0||i===n?0:curve);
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
  readonly mountains?:MountainGrades;
  readonly pads:Pad[]=[];
  readonly bends=new Map<number,Bend>();
  private ridges=new Map<number,Pad[]>();
  private terrain=new Map<number,Pad[]>();
  private roads=new Map<number,Bend[]>();
  constructor(map:CityMap){
    const c=map.city;
    let strength=(c.landscape?.elevation??65)/100;
    if(strength && (c.geography?.valley || strength>.75)){
      this.mountains=new MountainGrades(map, strength**2 * (c.region==='mountains'?1.15:1));
      if(c.geography?.valley){fields.set(c,this);return;}
      // Retain the original horizontal bends of classic towns, but do
      // not add their old block-to-block crossfall on top of the grade.
      strength=0;
    }
    const home=new Set<number>(),buildable=new Set<number>();
    // Expand continuous residential areas. Exclude special sites and the
    // railway, preserving headroom and fixed service entrances.
    for(const b of c.blocks){
      const r=b.rect;
      if(b.court||!b.lots.length||
        c.ways.some(w=>w.axis==='v'?w.pos>r.x0-14&&w.pos<r.x1+14:w.pos>r.y0-14&&w.pos<r.y1+14))continue;
      if(b.lots.every(id=>c.lots[id].use==='yard'))home.add(b.id);
      else if(['residential','commercial','midtown','downtown','barrio','projects','industrial'].includes(ZONES[b.zone].id)&&
        b.lots.every(id=>{
          const l=c.lots[id];
          return (l.use==='parking'||l.use==='building'||l.use==='plaza')&&l.service===undefined&&
            l.square===undefined&&l.campus===undefined&&!l.airport&&!l.building?.gen;
        }))buildable.add(b.id);
    }
    const edge=(v:number,lines:City['xs'],sign:number)=>lines.find(l=>Math.abs(l.pos+sign*l.width/2-v)<.01);
    for(const b of c.blocks){
      if(!strength||(!home.has(b.id)&&!buildable.has(b.id)))continue;
      const r=b.rect;
      const l=edge(r.x0,c.xs,1),right=edge(r.x1,c.xs,-1),t=edge(r.y0,c.ys,1),bottom=edge(r.y1,c.ys,-1);
      if(!l||!right||!t||!bottom||Math.min(l.width,right.width,t.width,bottom.width)<12)continue;
      if(map.river&&bottom.pos+BLEND+SIDEWALK_W>map.river.y0&&t.pos-BLEND-SIDEWALK_W<map.river.y1)continue;
      if(c.inland?.some(a=>a.x0<r.x1+12&&a.x1>r.x0-12&&a.y0<r.y1+12&&a.y1>r.y0-12))continue;
      const x=(r.x0+r.x1)/2,y=(r.y0+r.y1)/2;
      if(buildable.has(b.id)&&b.lots.some(i=>{
        const a=c.lots[i].building?.rect;
        return a&&Math.min(a.x0-l.pos,right.pos-a.x1,a.y0-t.pos,bottom.pos-a.y1)<BLEND+.25;
      }))continue;
      // A missing pad across the perimeter used to bank the entire avenue.
      // Keep the outer row level and limit the crossfall between adjoining lots.
      if(c.geography?.edges && Math.min(l.pos,t.pos,MAP_W-right.pos,MAP_H-bottom.pos)<LAND0+14)continue;
      const height=c.geography?.edges ? strength*.49 : strength*(3.4+.55*Math.cos(x*.011+c.seed)*Math.sin(y*.015-c.seed));
      const p={x0:l.pos,x1:right.pos,y0:t.pos,y1:bottom.pos,height,block:b.id};
      this.pads.push(p);
      index(this.terrain,p,{x0:p.x0-BLEND,x1:p.x1+BLEND,y0:p.y0-BLEND,y1:p.y1+BLEND});
    }
    // Raise successive rings of adjoining blocks. At each step all four
    // neighboring pads must exist, bounding the rise across every street.
    let ring=new Set(this.pads.map(p=>p.block));
    for(let i=0;i<5&&ring.size;i++){
      const next=new Set<number>();
      for(const p of this.pads){
        if(!ring.has(p.block))continue;
        const x=(p.x0+p.x1)/2,y=(p.y0+p.y1)/2;
        if([[x,p.y0-12],[x,p.y1+12],[p.x0-12,y],[p.x1+12,y]].every(([a,b])=>ring.has(map.blockAt(a,b)?.id??-1))){
          next.add(p.block);
          p.height+=(c.geography?.edges ? .55 : 3.1)*strength;
        }
      }
      ring=next;
    }
    // Keep houses, yards, tracks, ponds and villages level. Open fields
    // have enough room to rise over a longer run than a city street.
    if(strength)for(const farm of c.farms??[]){
      if(!farm.tracks||farm.tracks.length!==3)continue;
      const [a,b]=farm.tracks;
      // The two parallel sides of the farm loop bound its open cropland.
      const r=a.x1<=b.x0?{x0:a.x1,x1:b.x0,y0:a.y0,y1:a.y1}:
        {x0:a.x0,x1:a.x1,y0:a.y1,y1:b.y0};
      if(farm.village){
        const v=farm.village;
        if(a.x1<=b.x0){
          if(v.y0<=r.y0)r.y0=v.y1;else r.y1=v.y0;
        }else if(v.x0<=r.x0)r.x0=v.x1;else r.x1=v.x0;
      }
      if(c.ponds.some(a=>a.x0<r.x1&&a.x1>r.x0&&a.y0<r.y1&&a.y1>r.y0))continue;
      const span=Math.min(r.x1-r.x0,r.y1-r.y0)-16;
      if(span<32)continue;
      index(this.ridges,{x0:r.x0+8,y0:r.y0+8,x1:r.x1-8,y1:r.y1-8,
        height:span*.26*strength*strength,block:c.lots[farm.lot].block},r);
    }
    // Regional curves come from the surveyed network. Warping a straight
    // block between fixed corners made its pavement oscillate under cars.
    if(c.geography?.valley){fields.set(c,this);return;}
    const regional=!!c.geography?.edges;
    for(const s of c.segs){
      if(s.ux!==undefined||s.alley||s.trail||s.parking)continue;
      const h=s.axis==='h',center=h?s.y0:s.x0;
      let start=(h?s.x0:s.y0)+16,end=(h?s.x1:s.y1)-16;
      if(s.bridge){
        const b=c.bridges.find(b=>Math.abs(center-(b.x0+b.x1)/2)<.01);
        if(!b||h||b===c.bridges[0]||b===c.bridges[c.bridges.length-1])continue;
        start=b.y0;end=b.y1;
      }else{
        if(end-start<(regional?38:64)||s.width<(regional?9:14))continue;
        const flank=(a:number,side:number)=>map.blockAt(h?a:center+side*10,h?center+side*10:a);
        if(![-1,1].every(side=>[start,(start+end)/2,end].every(a=>{
          const id=flank(a,side)?.id??-1;
          return home.has(id) || (regional && buildable.has(id));
        })))continue;
      }
      // Stay inside the three metre sidewalk blend so the inverse is unique.
      const salt=Math.imul(c.seed^s.id,0x45d9f3b)>>>0;
      const bow=regional ? (salt&0x10000?1:-1)*Math.min(2.45,(end-start)*(.024+.018*(salt&255)/255))
        : (s.id%2?1:-1)*Math.min(1.55,(end-start)*.024);
      const bend=new Bend(s,h,start,end,center,s.width/2,bow,regional&&!s.bridge&&end-start>80&&(salt&4)!==0);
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
    if(this.mountains)return this.mountains.height(x,y);
    const cell=key(x,y);
    const ridges=this.ridges.get(cell);
    if(ridges)for(const p of ridges){
      if(x<=p.x0||x>=p.x1||y<=p.y0||y>=p.y1)continue;
      const u=(x-p.x0)/(p.x1-p.x0),v=(y-p.y0)/(p.y1-p.y0);
      const ridge=Math.sin(Math.PI*u)*Math.sin(Math.PI*v);
      return p.height*ridge*ridge*(1+.14*Math.sin(7*u+5*v));
    }
    const pads=this.terrain.get(cell);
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
    if(this.mountains){
      // Flat tiles (water, airports, etc.) keep their original two triangles.
      for(let j=y;j<=y+size;j+=GRID)for(let i=x;i<=x+size;i+=GRID){
        if(!this.mountains.height(i,j)&&!this.roads.has(key(x,y)))continue;
        for(let d=GRID;d<size;d+=GRID){xs.add(x+d);ys.add(y+d);}
        return;
      }
      return;
    }
    for(const p of this.ridges.get(key(x,y))??[]){
      for(let a=p.x0;a<p.x1;a+=2)xs.add(a);
      for(let a=p.y0;a<p.y1;a+=2)ys.add(a);
      xs.add(p.x1);ys.add(p.y1);
    }
    for(const p of this.terrain.get(key(x,y))??[]){
      for(let i=-4;i<=4;i++){
        const d=BLEND*i/4;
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
