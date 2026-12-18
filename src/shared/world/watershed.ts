import { KERB_H,ABUTMENT } from './roadSurface';
import { Rng } from '../rng';
import { MAP_W as W, MAP_H as H } from './worldSpec';
import type { City, Segment } from './cityTypes';
import type { Rect } from '../math';

export type Point={x:number;y:number};
export type Station=Point & {nx:number;ny:number;radius:number};
export interface Watershed {
  from:number; to:number;
  channel:Station[];
  avenues:Point[][];
  crossings:number[];
}
const tau=2*Math.PI;
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
export function offset(p:Station,d:number){
  return {x:p.x+p.nx*d,y:p.y+p.ny*d};
}
// Survey the valley before locating any streets or parcels. Opposite coasts
// have independent mouth positions. Adjacent coasts meet on a quarter arc.
export function watershed(seed:number,meander:number):Watershed {
  const rng=new Rng(seed^0x45be29d);
  const [from,to]=rng.pick([[0,2],[3,1],[0,1],[1,2],[2,3],[3,0]]);
  const u=rng.range(.39,.61),v=rng.range(.39,.61);
  const a=rng.range(0,tau),b=rng.range(0,tau),freq=rng.int(2,3);
  const base=(t:number)=>{
    const c=Math.cos(t*Math.PI/2),s=Math.sin(t*Math.PI/2);
    switch(from*4+to){
      case 2:return {x:W*(u+(v-u)*t),y:H*t};
      case 13:return {x:W*t,y:H*(u+(v-u)*t)};
      case 1:return {x:W*(1-u*c),y:H*v*s};
      case 6:return {x:W*(1-u*s),y:H*(1-v*c)};
      case 11:return {x:W*u*c,y:H*(1-v*s)};
      default:return {x:W*u*s,y:H*v*c};
    }
  };
  const normal=(p:Point,q:Point)=>{
    const l=distance(p,q);
    return {nx:(p.y-q.y)/l,ny:(q.x-p.x)/l};
  };
  let amplitude=1;
  const point=(t:number)=>{
    const p=base(t),n=normal(base(t-.001),base(t+.001));
    const strength=(1-Math.cos(Math.PI*t)**10)*(.35+.65*meander/100);
    const d=amplitude*strength*(84*Math.sin(tau*t+a)+43*Math.sin(freq*tau*t+b)+9*Math.sin(5*tau*t+a));
    return {x:p.x+n.nx*d,y:p.y+n.ny*d};
  };
  const channel:Station[]=[];
  const width=rng.range(25,34);
  // A tight hairpin can reverse the inner parkway. Limit curvature
  // before offsetting either bank, retaining the same phases and mouths.
  for(;;){
    channel.length=0;
    for(let i=0;i<=512;i++){
      const t=i/512,p=point(t);
      const n=normal(point(Math.max(0,t-.001)),point(Math.min(1,t+.001)));
      const prev=channel[i-1];
      if(prev && amplitude>.05 && 110*Math.hypot(n.nx-prev.nx,n.ny-prev.ny)>distance(prev,p))break;
      channel.push({...p,...n,radius:width+4*Math.sin(tau*3*t+a)+2*Math.sin(7*tau*t+b)});
    }
    if(channel.length===513)break;
    amplitude*=.83;
  }
  // Follow both banks with collector roads. Resample by distance rather
  // than by block count. The bridge nodes are shared by both banks.
  const stops:number[]=[];
  for(let i=0;i<channel.length;i++){
    const p=channel[i];
    if(Math.min(p.x,p.y,W-p.x,H-p.y)<165)continue;
    if(!stops.length||distance(p,channel[stops[stops.length-1]])>37)stops.push(i);
  }
  const avenues=[-1,1].map(side=>stops.map(i=>offset(channel[i],side*64)));
  const crossings:number[]=[];
  const spacing=rng.int(10,16);
  for(let i=2;i<stops.length-1;i+=spacing)crossings.push(i);
  if(!crossings.length)crossings.push(Math.floor(stops.length/2));
  // Arterial branches grow away from the floodplain. Keep separation from
  // previously traced routes so every crossing is an explicit graph vertex.
  for(const side of [0,1]){
    const bank=avenues[side];
    for(let i=rng.int(3,7);i<bank.length-2;i+=rng.int(9,15)){
      if(crossings.includes(i))continue;
      const p=bank[i],q=channel[stops[i]],path=[p];
      let angle=Math.atan2(p.y-q.y,p.x-q.x)+rng.range(-.49,.49);
      const bend=rng.range(-.11,.11),steps=rng.int(8,22);
      for(let j=1;j<=steps;j++){
        angle+=bend*Math.sin(j*.37);
        const last=path[j-1],r={x:last.x+44*Math.cos(angle),y:last.y+44*Math.sin(angle)};
        if(Math.min(r.x,r.y,W-r.x,H-r.y)<126 ||
          channel.some((c,k)=>k%3===0 && distance(c,r)<82) ||
          avenues.some(line=>line.some(z=>distance(z,r)<(line===bank&&j===1?31:64))))break;
        path.push(r);
      }
      if(path.length>=5)avenues.push(path);
    }
  }
  return {from,to,channel,avenues,crossings};
}

export function reserved(w:Watershed,r:Rect){
  const near=(p:Point,d:number)=>p.x>r.x0-d&&p.x<r.x1+d&&p.y>r.y0-d&&p.y<r.y1+d;
  return w.channel.some(p=>near(p,p.radius+28))||w.avenues.some(line=>line.some(p=>near(p,23)));
}
const tile=(x:number,y:number)=>Math.floor(x/64)+Math.floor(y/64)*65536;
const indices=new WeakMap<Watershed,Map<number,number[]>>();
function index(w:Watershed,rows:Station[]){
  const cells=new Map<number,number[]>();
  for(let i=1;i<rows.length;i++){
    const p=rows[i],key=tile(p.x,p.y);
    for(let j=-2;j<=2;j++)for(let k=-2;k<=2;k++){
      const id=key+j*65536+k;
      if(!cells.has(id))cells.set(id,[]);
      cells.get(id)!.push(i);
    }
  }
  indices.set(w,cells);
  return cells;
}
// The last surveyed cross-section is open on a sea edge. Other endpoints
// continue upstream through the countryside. Keep the exact tangent, including
// diagonal approaches, for both the fishing simulation and the surface shader.
export type Outlet = Point & {inX:number;inY:number;radius:number};
const openings=new WeakMap<City,Outlet[]>();
export function oceanOutlets(c:City):readonly Outlet[]{
  let rows=openings.get(c);
  if(rows)return rows;
  rows=[];
  const v=c.geography?.valley;
  if(v && c.edge==='sea')for(const end of [false,true]){
    if(c.geography?.edges?.[end?v.to:v.from]!=='ocean')continue;
    const p=v.channel[end?v.channel.length-1:0],sign=end?-1:1;
    rows.push({x:p.x,y:p.y,inX:sign*p.ny,inY:-sign*p.nx,radius:p.radius});
  }
  openings.set(c,rows);
  return rows;
}
export const upstream=(o:Outlet,x:number,y:number)=>(x-o.x)*o.inX+(y-o.y)*o.inY;
export const acrossMouth=(o:Outlet,x:number,y:number)=>(y-o.y)*o.inX-(x-o.x)*o.inY;

// Signed metres inside the nominal bank, positive towards the thalweg.
export function riverDistance(c:City,x:number,y:number){
  const w=c.geography?.valley;
  if(!w)return -Infinity;
  const rows=course(c);
  const list=(indices.get(w)??index(w,rows)).get(tile(x,y));
  if(!list)return -Infinity;
  let best=Infinity,radius=0;
  for(const i of list){
    const p=rows[i-1],q=rows[i],dx=q.x-p.x,dy=q.y-p.y;
    const t=Math.max(0,Math.min(1,((x-p.x)*dx+(y-p.y)*dy)/(dx*dx+dy*dy)));
    const d=(x-p.x-t*dx)**2+(y-p.y-t*dy)**2;
    if(d<best){best=d;radius=p.radius+t*(q.radius-p.radius);}
  }
  // A clamped segment normally has a semicircular end cap. Beyond the
  // outlet the ocean supplies the floor and water, never a closing bank.
  if(x<64||y<64||x>W-64||y>H-64)for(const o of oceanOutlets(c)){
    if(Math.abs(x-o.x)<80&&Math.abs(y-o.y)<80&&upstream(o,x,y)<-1e-6)return -Infinity;
  }
  return radius-Math.sqrt(best);
}
export const bed=(d:number)=>-Math.min(6,Math.max(0,(d+5)*.21));
export function onLink(s:Segment,x:number,y:number,extra=0){
  const ax=x-s.x0,ay=y-s.y0,h=s.width/2+extra;
  if(Math.abs(ax*s.uy!-ay*s.ux!)>h)return false;
  const a=ax*s.ux!+ay*s.uy!;
  return a>=-h && a<=(s.x1-s.x0)*s.ux!+(s.y1-s.y0)*s.uy!+h;
}
const links=new WeakMap<City,Map<number,Segment[]>>();
export function linksNear(c:City,x:number,y:number){
  if(!c.geography?.valley)return;
  let cells=links.get(c);
  if(!cells){
    cells=new Map();links.set(c,cells);
    for(const s of c.segs)if(s.ux!==undefined){
      for(let i=Math.floor((Math.min(s.x0,s.x1)-14)/64);i<=Math.floor((Math.max(s.x0,s.x1)+14)/64);i++)
        for(let j=Math.floor((Math.min(s.y0,s.y1)-14)/64);j<=Math.floor((Math.max(s.y0,s.y1)+14)/64);j++){
          const id=i+j*65536;
          if(!cells.has(id))cells.set(id,[]);
          cells.get(id)!.push(s);
        }
    }
  }
  return cells.get(tile(x,y));
}
// Older grids can put a through street directly over the mouth, sometimes
// with a segment boundary midstream. Fit one continuous span across both banks
// without modifying the road graph or routing IDs.
export function northDeck(c:City):Segment|undefined {
  const w=c.geography?.valley;
  if(!w || (w.from!==0 && w.to!==0))return;
  const y=c.ys[0].pos;
  for(let i=1;i<w.channel.length;i++){
    const p=w.channel[i-1],q=w.channel[i];
    if((p.y-y)*(q.y-y)>0 || p.y===q.y)continue;
    const x=p.x+(q.x-p.x)*(y-p.y)/(q.y-p.y);
    const road=c.segs.find(s=>s.y0===y && s.y1===y && s.x0<=x && s.x1>=x);
    if(!road)return;
    // Match the parkway spans but land at grade before any side street.
    // Keep the full deck under the junction even if the ramp is shorter.
    const x0=x-64,x1=x+64;
    let start=ABUTMENT,end=x1-x0-ABUTMENT;
    for(const n of c.nodes){
      if(n.y!==y || n.segs.length<3)continue;
      if(n.x<x)start=Math.max(start,n.x-x0+6);
      else end=Math.min(end,n.x-x0-6);
    }
    return {...road,x0,x1,ux:1,uy:0,bridge:true,parking:false,ramps:{start,end}};
  }
}
// Keep guardrails clear of turns. The north side faces the map edge.
export function railRange(c:City,s:Segment,side:number){
  let start=ABUTMENT,end=Math.hypot(s.x1-s.x0,s.y1-s.y0)-ABUTMENT;
  if(s===c.northDeck && side>0)for(const n of c.nodes){
    if(n.y!==s.y0 || n.segs.length<3)continue;
    const d=n.x-s.x0;
    if(d<(s.x1-s.x0)/2)start=Math.max(start,d+12);
    else end=Math.min(end,d-12);
  }
  return {start,end};
}
export function valleyBridges(c:City){
  const spans=c.segs.filter(s=>s.ux!==undefined && s.bridge);
  if(c.northDeck)spans.push(c.northDeck);
  return spans;
}
export function linkAt(c:City,x:number,y:number,walk=0){
  if(c.northDeck && onLink(c.northDeck,x,y,walk))return c.northDeck;
  return linksNear(c,x,y)?.find(s=>onLink(s,x,y,walk));
}

// Carry a channel through the visible countryside beyond the playable edge.
const extensions=new WeakMap<Watershed,Station[]>();
export function course(c:City){
  const w=c.geography!.valley!;
  let rows=extensions.get(w);
  if(rows)return rows;
  rows=w.channel.slice();
  for(const end of [false,true]){
    const side=end?w.to:w.from;
    if(c.geography!.edges?.[side]==='ocean')continue;
    const p=end?w.channel[w.channel.length-1]:w.channel[0];
    for(let d=6;d<=1080;d+=6){
      const r={...p,x:p.x+(end?1:-1)*p.ny*d,y:p.y-(end?1:-1)*p.nx*d};
      if(end)rows.push(r);else rows.unshift(r);
    }
  }
  extensions.set(w,rows);
  return rows;
}
export function deckHeight(s:Segment,d:number){
  const length=Math.hypot(s.x1-s.x0,s.y1-s.y0);
  const start=s.ramps?.start??ABUTMENT,end=s.ramps?.end??length-ABUTMENT;
  const t=(d-start)/Math.max(.01,end-start);
  return -KERB_H+(s.bridge?(2.432+KERB_H)*Math.sin(Math.PI*Math.max(0,Math.min(1,t)))**2:0);
}
export function mouths(c:City){
  const w=c.geography?.valley;
  if(!w)return [];
  return [w.from,w.to].map((side,i)=>{
    const p=w.channel[i?w.channel.length-1:0];
    const q=w.channel[i?w.channel.length-25:24];
    return {x0:Math.min(p.x,q.x)-64,y0:Math.min(p.y,q.y)-64,x1:Math.max(p.x,q.x)+64,y1:Math.max(p.y,q.y)+64};
  });
}

// Grow secondary routes in unserved areas, including the far side of a
// town where the river only clips one corner. Each route follows a seeded
// heading field. Parcel boundaries play no part in choosing its direction.
export function inlandRoutes(w:Watershed,seed:number,sites:Rect[]){
  const rng=new Rng(seed^0x2736c13);
  const points=w.avenues.flat();
  function clearance(p:Point){
    let d=Math.min(p.x,p.y,W-p.x,H-p.y);
    for(const r of sites)d=Math.min(d,Math.hypot(Math.max(0,r.x0-p.x,p.x-r.x1),Math.max(0,r.y0-p.y,p.y-r.y1)));
    for(const q of points)d=Math.min(d,distance(p,q));
    return d;
  }
  const count=rng.int(5,10);
  for(let k=0;k<count;k++){
    let best=0,start={x:0,y:0};
    for(let i=0;i<75;i++){
      const p={x:rng.range(225,W-225),y:rng.range(225,H-225)},d=clearance(p);
      if(d>best){best=d;start=p;}
    }
    if(best<285)break;
    const angle=rng.range(0,Math.PI),turn=rng.range(-.12,.12),phase=rng.range(0,tau);
    const line=[start];
    for(const sign of [-1,1]){
      let heading=angle,p=start;
      for(let j=1;j<18;j++){
        heading+=sign*(turn+.09*Math.sin(phase+sign*j*.37));
        const q={x:p.x+sign*42*Math.cos(heading),y:p.y+sign*42*Math.sin(heading)};
        if(Math.min(q.x,q.y,W-q.x,H-q.y)<145||clearance(q)<95||
          w.channel.some(c=>distance(c,q)<110))break;
        if(sign===1)line.push(q);else line.unshift(q);
        p=q;
      }
    }
    if(line.length<6)continue;
    w.avenues.push(line);
    points.push(...line);
  }
}

// Plant clusters in the open space between the water and its parkways.
// Use the city's tree list so view distance, seasons and collisions agree.
export function plantBanks(c:City){
  const w=c.geography?.valley;
  if(!w)return;
  const rng=new Rng(c.seed^0x8fa522);
  const first=c.trees.length;
  for(const side of [-1,1]){
    let last=first;
    for(let i=0;i<w.channel.length;i+=rng.int(1,4)){
      const p=w.channel[i];
      if(Math.min(p.x,p.y,W-p.x,H-p.y)<170||rng.chance(c.region==='southwest'?.7:.22))continue;
      const q=offset(p,side*rng.range(p.radius+9,52));
      const r=c.railway;
      if(r&&Math.abs((r.axis==='h'?q.y:q.x)-r.pos)<18)continue;
      if(linkAt(c,q.x,q.y,6)||riverDistance(c,q.x,q.y)>-7)continue;
      if(c.geography?.frontage&&c.blocks.some(b=>b.frontage!==undefined&&q.x>b.rect.x0-3&&q.x<b.rect.x1+3&&q.y>b.rect.y0-3&&q.y<b.rect.y1+3))continue;
      while(last<c.trees.length&&distance(c.trees[last],q)>55)last++;
      if(c.trees.slice(last).some(t=>distance(t,q)<6))continue;
      c.trees.push({...q,r:rng.range(1.6,3.1)});
    }
  }
}
