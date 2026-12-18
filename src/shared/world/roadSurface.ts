import { point,shoreStart } from './frontier';
// Ground, paint and traffic use the same survey. Distances are metres in
// map space. The city's saved street IDs remain the navigation graph.
import type { City, RoadNode, Segment } from './cityTypes';
import type { Point } from './watershed';
export const KERB_H=.13;
export const ABUTMENT=10;
export type Patch={points:Point[];x0:number;y0:number;x1:number;y1:number};
export type Section={x:number;y:number;nx:number;ny:number;half:number;at:number};
export type Approach={trim:number;through:boolean;half:number;other?:Segment;transition?:Segment;run:number};
export type Corridor={seg:Segment;rows:Section[];start:Approach;end:Approach;length:number};
const length=(s:Segment)=>Math.hypot(s.x1-s.x0,s.y1-s.y0);
// Do not extend the grid's missing arm into a diagonal intersection.
export function gridJunction(c:City,n:RoadNode){
  return !c.geography?.valley||n.segs.every(k=>c.segs[k].ux===undefined);
}
export function outward(s:Segment,n:RoadNode){
  const dir=s.a===n.id?1:-1;
  return {x:dir*(s.ux??(s.axis==='h'?1:0)),y:dir*(s.uy??(s.axis==='v'?1:0))};
}
type RoadGraph = Pick<City, 'nodes' | 'segs' | 'exits'>;
export function approach(c:RoadGraph,s:Segment,n:RoadNode):Approach{
  const dir=outward(s,n),half=s.width/2;
  let trim=0;
  for(const id of n.segs){
    if(id===s.id)continue;
    const other=c.segs[id],d=outward(other,n);
    const cos=dir.x*d.x+dir.y*d.y,sin=Math.abs(dir.x*d.y-dir.y*d.x);
    // At an ordinary bend the two halves share a tangent and width.
    // Very sharp corners in older saves get a clear turning area instead.
    if(n.segs.length===2&&s.ux!==undefined&&other.ux!==undefined&&cos<-.01){
      const run=Math.min(9,length(s)*.31,length(other)*.31);
      return {through:true,trim:0,run,half:(s.width+other.width)/4,other};
    }
    // Carry a local profile onto the connector only when there is
    // enough room for the inside radius. Otherwise keep a turning apron.
    if(n.segs.length===2&&(s.ux===undefined)!==(other.ux===undefined)&&cos<-.84){
      const local=s.ux===undefined?s:other,link=local===s?other:s;
      const run=Math.min(local.lanes>1?34:24,length(link)*.47);
      if(!local.alley&&!local.trail&&run>Math.max(17,4*sin*(local.width/2+2))){
        return {through:true,transition:local,trim:0,run:local===s?0:run,half:local.width/2};
      }
    }
    // Last point where a cross section can touch another approach,
    // including the inside corner at an oblique intersection.
    const clear=cos<=0?other.width/2:(other.width/2+half*cos)/Math.max(.01,sin);
    trim=Math.max(trim,clear+(n.segs.length===2?1.6:1.25));
  }
  return {trim,through:false,half,run:0};
}
export function stopDistance(c:City,s:Segment,n:RoadNode){
  if(!c.geography?.valley||!n.segs.some(id=>c.segs[id].ux!==undefined))return;
  const j=approach(c,s,n);
  if(j.through)return j.run;
  if(!j.trim)return;
  const base=s.ux===undefined?Math.max(j.trim,(s.axis==='h'?n.wv:n.wh)/2+.5):j.trim;
  return base+crossing(s,n,base);
}
export function crossing(s:Segment,n:RoadNode,base:number){
  return n.segs.length>=3&&!s.bridge&&!s.alley&&!s.trail&&!s.highway&&base+4<length(s)/2?2.8:0;
}
export function project(r:Corridor,x:number,y:number){
  let d2=Infinity,t=0;
  for(let i=1;i<r.rows.length;i++){
    const a=r.rows[i-1],b=r.rows[i],dx=b.x-a.x,dy=b.y-a.y;
    const f=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy)));
    const d=(x-a.x-f*dx)**2+(y-a.y-f*dy)**2;
    if(d<d2){d2=d;t=a.at+f*(b.at-a.at);}
  }
  return {d2,t};
}
export function side(p:Section,d:number):Point{
  return {x:p.x+p.nx*d,y:p.y+p.ny*d};
}
function corridor(c:RoadGraph,s:Segment):Corridor{
  const a=c.nodes[s.a],b=c.nodes[s.b],start=approach(c,s,a),end=approach(c,s,b);
  const rows:Section[]=[],len=length(s),half=s.width/2;
  // Evaluate the same quadratic in both directions at a shared bend.
  // Each side owns half, so paint, pavement and the walk meet exactly.
  function terminal(n:RoadNode,j:Approach,sign:number){
    const u=outward(s,n);
    const stations:Section[]=[];
    if(j.transition){
      const v=outward(j.transition,n);
      for(let i=0;i<=10;i++){
        const f=i/10,b=f*(1-f)**2,db=(1-f)*(1-3*f);
        const dx=u.x-db*(u.x+v.x),dy=u.y-db*(u.y+v.y),k=sign/Math.hypot(dx,dy);
        stations.push({x:n.x+j.run*(f*u.x-b*(u.x+v.x)),y:n.y+j.run*(f*u.y-b*(u.y+v.y)),
          nx:-dy*k,ny:dx*k,half:j.half+(half-j.half)*f*f*(3-2*f),at:sign>0?j.run*f:len-j.run*f});
      }
    }else if(j.other){
      const v=outward(j.other,n);
      for(let i=0;i<=4;i++){
        const t=.5+i/8,r=1-t,dx=t*u.x-r*v.x,dy=t*u.y-r*v.y;
        const k=sign/Math.hypot(dx,dy),f=2*t-1;
        const x=n.x+j.run*(r*r*v.x+t*t*u.x),y=n.y+j.run*(r*r*v.y+t*t*u.y);
        stations.push({x,y,nx:-dy*k,ny:dx*k,half:j.half+(half-j.half)*f*f*(3-2*f),
          at:sign>0?j.run*f:len-j.run*f});
      }
    }else{
      stations.push({x:n.x,y:n.y,nx:-s.uy!,ny:s.ux!,half,at:sign>0?0:len});
    }
    rows.push(...(sign>0?stations:stations.reverse()));
  }
  terminal(a,start,1);terminal(b,end,-1);
  return {seg:s,rows,start,end,length:len};
}
export function station(r:Corridor,t:number):Section{
  const rows=r.rows;
  let i=1;
  while(i<rows.length-1&&rows[i].at<t)i++;
  const a=rows[i-1],b=rows[i],f=(t-a.at)/(b.at-a.at);
  return {at:t,x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f,
    nx:a.nx+(b.nx-a.nx)*f,ny:a.ny+(b.ny-a.ny)*f,half:a.half+(b.half-a.half)*f};
}
function patch(points:Point[]):Patch {
  let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
  for(const p of points){
    x0=Math.min(x0,p.x);x1=Math.max(x1,p.x);y0=Math.min(y0,p.y);y1=Math.max(y1,p.y);
  }
  return {points,x0,x1,y0,y1};
}
export function inside(p:Patch,x:number,y:number){
  if(x<p.x0-1e-7||x>p.x1+1e-7||y<p.y0-1e-7||y>p.y1+1e-7)return false;
  let a=p.points[p.points.length-1];
  for(const b of p.points){
    if((b.x-a.x)*(y-a.y)-(b.y-a.y)*(x-a.x)<-1e-7)return false;
    a=b;
  }
  return true;
}
const tile=(x:number,y:number)=>Math.floor(x/64)+65536*Math.floor(y/64);
export class Survey {
  cells=new Map<number,Patch[]>();
  roads=new Map<number,Corridor>();
  patches:Patch[]=[];
  walks:Patch[]=[];
  nearby(x:number,y:number,x1:number,y1:number){
    if(x%64===0&&y%64===0&&x1-x===64&&y1-y===64)return this.cells.get(tile(x,y))??[];
    return this.patches.filter(p=>p.x1>=x&&p.y1>=y&&p.x0<=x1&&p.y0<=y1);
  }
  constructor(c:RoadGraph,readonly exits=c.exits){
    const add=(p:Patch)=>{
      this.patches.push(p);
      for(let i=Math.floor(p.x0/64);i<=Math.floor(p.x1/64);i++)
        for(let j=Math.floor(p.y0/64);j<=Math.floor(p.y1/64);j++){
          const key=i+65536*j;
          if(!this.cells.has(key))this.cells.set(key,[]);
          this.cells.get(key)!.push(p);
        }
    };
    for(const e of exits??[]){
      if(e.kind==='ocean')continue;
      const w=(e.width??20)/2;
      const a=point(e.side,e.at-w,shoreStart()-12),b=point(e.side,e.at+w,shoreStart()+1);
      const x0=Math.min(a.x,b.x),y0=Math.min(a.y,b.y),x1=Math.max(a.x,b.x),y1=Math.max(a.y,b.y);
      add(patch([{x:x0,y:y0},{x:x1,y:y0},{x:x1,y:y1},{x:x0,y:y1}]));
    }
    for(const s of c.segs)if(s.ux!==undefined){
      const road=corridor(c,s);
      this.roads.set(s.id,road);
      for(let i=1;i<road.rows.length;i++){
        const a=road.rows[i-1],b=road.rows[i];
        const ribbon=(extra:number)=>patch([side(a,-a.half-extra),side(b,-b.half-extra),
          side(b,b.half+extra),side(a,a.half+extra)]);
        add(ribbon(0));this.walks.push(ribbon(s.sidewalk??2));
      }
    }
    for(const n of c.nodes){
      const arms=n.segs.map(id=>this.roads.get(id)).filter((r):r is Corridor=>!!r);
      if(!arms.length||arms.some(r=>(r.seg.a===n.id?r.start:r.end).through))continue;
      const radius=Math.max(...n.segs.map(k=>c.segs[k].width/2));
      const cap=(r:number)=>patch(Array.from({length:16},(_,i)=>({
        x:n.x+r*Math.cos(i*Math.PI/8),y:n.y+r*Math.sin(i*Math.PI/8)})));
      add(cap(radius));this.walks.push(cap(radius+2));
      // Meet the two inside curb lines with a tangent arc. Only fill
      // corners involving an avenue, leaving local parcels intact.
      const rays=n.segs.map(id=>{
        const s=c.segs[id],u=outward(s,n);
        return {...u,s,angle:Math.atan2(u.y,u.x)};
      }).sort((a,b)=>a.angle-b.angle);
      for(let i=0;i<rays.length;i++){
        const a=rays[i],b=rays[(i+1)%rays.length];
        // At a mixed node even two local arms need their shared corner.
        if(a.s.ux===undefined&&b.s.ux===undefined&&a.x*b.y-a.y*b.x>.99){
          const u=a.s.width/2,v=b.s.width/2;
          const q={x:n.x+a.x*v,y:n.y+a.y*v},r={x:n.x+b.x*u,y:n.y+b.y*u};
          add(patch([n,q,{x:q.x+r.x-n.x,y:q.y+r.y-n.y},r]));
          continue;
        }
        const sin=a.x*b.y-a.y*b.x,cos=a.x*b.x+a.y*b.y;
        if(sin<.25||cos<-.85)continue;
        const u=(b.s.width+a.s.width*cos)/(2*sin),v=(a.s.width+b.s.width*cos)/(2*sin);
        if(Math.min(u,v)<0||Math.max(u,v)>16)continue;
        const x=n.x+u*a.x-a.y*a.s.width/2,y=n.y+u*a.y+a.x*a.s.width/2;
        const arc=(t:number)=>({x:x+1.2*((1-t)**2*a.x+t*t*b.x),y:y+1.2*((1-t)**2*a.y+t*t*b.y)});
        for(let k=0;k<3;k++)add(patch([n,arc(k/3),arc((k+1)/3)]));
      }
    }
  }
}
const cache=new WeakMap<City,Survey>();
export function survey(c:City){
  let v=cache.get(c);
  if(!v||v.exits!==c.exits){v=new Survey(c);cache.set(c,v);}
  return v;
}
export function onPavement(c:City,x:number,y:number){
  if(!c.geography?.valley)return false;
  const group=survey(c).cells.get(tile(x,y));
  if(group)for(const p of group)if(inside(p,x,y))return true;
  return false;
}
