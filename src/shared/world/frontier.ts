import { KERB_H } from './roadSurface';
import { riverDistance,mouths } from './watershed';
import type {Region} from '../regions';
import {SIDEWALK_W} from './cityTypes';
import type { City } from './cityTypes';
import type { CityMap } from './city';
import type { Body } from '../sim/physics';
import { LAND0, MAP_H, MAP_W } from './worldSpec';
import { Rng } from '../rng';

export const sides=['north','east','south','west'] as const;
export type Side=typeof sides[number];
export const kinds=['ocean','mountains','forest','prairie','desert'] as const;
export type Boundary=typeof kinds[number];
export interface Exit {side:Side; kind:Boundary; at:number; curve?:number; width?:number; lanes?:number}
export const opposite=(s:Side)=>sides[(sides.indexOf(s)+2)%4];
export const horizontal=(side:Side)=>side==='north'||side==='south';
export const bearing=(side:Side)=>(sides.indexOf(side)-1)*Math.PI/2;
export const limit=380, half=10;
export function point(side:Side,at:number,d:number){
  switch(side){
    case 'north':return {x:at,y:-d};
    case 'south':return {x:at,y:MAP_H+d};
    case 'east':return {x:MAP_W+d,y:at};
    case 'west':return {x:-d,y:at};
  }
}
// Weights in kinds order. Draw each shore separately, with an open road
// guaranteed even on island-like coastal seeds.
const profiles:Record<Region,number[]>={
  atlantic:[33,8,39,20,0], northeast:[30,21,46,3,0],
  greatLakes:[17,0,48,35,0], plains:[0,0,12,88,0],
  southeast:[21,6,54,19,0], gulf:[36,0,33,31,0],
  mountains:[0,65,24,11,0], southwest:[0,23,0,7,70],
  pacific:[37,30,16,6,11], northwest:[28,30,40,2,0],
};
export function terrain(seed:number,region?:Region){
  const rng=new Rng(seed^0x1fface);
  if(region){
    const draw=(min:number)=>{
      let n=rng.int(min,99);
      return kinds.find((_,i)=>(n-=profiles[region][i])<0)!;
    };
    const out=sides.map(()=>draw(0));
    if(!out.some(k=>k!=='ocean'))out[rng.int(0,3)]=draw(profiles[region][0]);
    return out;
  }
  return rng.shuffle<Boundary>(['mountains','forest','ocean','ocean']);
}
export function borders(map:CityMap):Exit[]{
  const c=map.city;
  const types:Boundary[]=c.geography ? c.geography.edges ?? terrain(c.seed) : sides.map(()=>'ocean');
  return sides.map((side,i)=>{
    const h=horizontal(side),length=h?MAP_W:MAP_H;
    const candidates=c.nodes.filter(n=>{
      const end=side==='north'?n.y:side==='south'?MAP_H-n.y:side==='west'?n.x:MAP_W-n.x;
      return end<LAND0+12 && n.segs.some(k=>c.segs[k].axis===(h?'v':'h'));
    });
    const hazards=[...mouths(c),...map.docks,...map.decks,...map.marinaGaps,...(c.beaches??[]).map(b=>b.rect)];
    let best=Infinity,at=length/2;
    for(const n of candidates){
      const a=h?n.x:n.y;
      if(a<200||a>length-200)continue;
      const path=roadRect({side,kind:types[i],at:a});
      const blocked=riverDistance(c,n.x,n.y)>-68 || hazards.some(r=>path.x1>r.x0-5&&path.x0<r.x1+5&&path.y1>r.y0-5&&path.y0<r.y1+5)
        || c.harbours?.some(port=>port.shore===side[0] && a>port.a-20 && a<port.b+20);
      const line=h?c.xs[n.i]:c.ys[n.j];
      const score=Math.abs(a-length/2)+(blocked?10000:0)+(line.highway?0:line.arterial?2000:4000);
      if(score<best){best=score;at=a;}
    }
    const line=(h?c.xs:c.ys).find(l=>l.pos===at);
    const rng=new Rng(c.seed^Math.imul(i+1,0x754aa1));
    const curve=c.geography?.edges ? rng.range(12,26)*(rng.next()<.5?-1:1) : 0;
    return {side,kind:types[i],at,curve,width:line?.width,lanes:line?.lanes};
  });
}
export const shoreStart=()=>SIDEWALK_W-LAND0;
// A broad bend, tangent to both the city junction and straight arrival lane.
export function center(e:Exit,d:number){
  if(!e.curve||d<=-40||d>=228)return e.at;
  const u=(d+40)/268;
  return e.at+e.curve*16*u*u*(1-u)*(1-u);
}
// The city tile ends at the promenade. Match its section there, then
// ease both shoulders out while the two travel lanes stay continuous.
export function highwaySection(e:Exit,d:number){
  const t=Math.min(1,Math.max(0,(d-shoreStart())/48));
  const f=t*t*(3-2*t),width=e.width??20;
  return {half:(width+(20-width)*f)/2,z:-KERB_H+(.025+KERB_H)*f,
    // A single approach lane opens into the outside acceleration lane.
    divider:3.6+.43*f,
    edge:(e.lanes===1?3.8:width/2-.4)*(1-f)+8.08*f};
}
export function edge(c:City,x:number,y:number){
  if(!c.exits || x>MAP_W+490 || (x>100 && y>100 && x<MAP_W-100 && y<MAP_H-100))return;
  const d=Math.max(-y,x-MAP_W,y-MAP_H,-x);
  const exit=c.exits[d===-y?0:d===x-MAP_W?1:d===y-MAP_H?2:3];
  const lateral=(horizontal(exit.side)?x:y)-center(exit,d);
  const w=c.geography?.valley?highwaySection(exit,d).half:half;
  return {exit,d,lateral,road:exit.kind!=='ocean'&&Math.abs(lateral)<=w};
}
export function onLand(c:City,x:number,y:number){
  const e=edge(c,x,y);
  if(!e||e.exit.kind==='ocean')return false;
  if(e.road)return true;
  if(e.d<startOf(c))return false;
  return !c.geography?.edges || shoreDrop(c,e.exit,e.lateral+center(e.exit,e.d),e.d)<1;
}
export function roadRect(e:Exit){
  const a=point(e.side,e.at-half,-90),b=point(e.side,e.at+half,limit+650);
  return {x0:Math.min(a.x,b.x),x1:Math.max(a.x,b.x),y0:Math.min(a.y,b.y),y1:Math.max(a.y,b.y)};
}
// Keep simulated distances in the base-world strip. Radial velocity survives
// the scrolling section, so steering back immediately closes on the skyline.
export function bound(c:City,b:Body,air:boolean){
  const e=edge(c,b.x,b.y);
  if(!e || e.d< -72)return;
  const {exit,d,lateral}=e;
  if(!air && exit.kind==='ocean')return;
  const side=exit.side;
  let cross=lateral;
  if(!air){
    // The flared end of the barrier is open to turning traffic at the junction.
    if(c.geography?.edges && d< -57)return;
    if(Math.abs(cross)>half+4){
      if(c.geography?.edges && d>limit){
        Object.assign(b,point(side,exit.at+cross,limit));
        // Scrolling lanes only exist on the interstate. Off-road, let riders
        // steer along the edge instead of spinning the wheels in place.
        if(horizontal(side))b.vy=0;else b.vx=0;
      }
      if(d<30||c.geography?.edges)return;
    }
    if(Math.abs(cross)>half-1.5){
      cross=Math.sign(cross)*(half-1.5);
      if(horizontal(side))b.vx=0;else b.vy=0;
    }
  }
  if(d>limit || cross!==lateral)Object.assign(b,point(side,center(exit,d)+cross,Math.min(d,limit)));
}

// Stations spanning the entire ring. Adjacent sides share their diagonal
// endpoints, even when one side is much longer than its neighbour.
export const spanOf=(e:Exit)=>horizontal(e.side)?MAP_W:MAP_H;
export const startOf=(c:City)=>c.geography?.edges?shoreStart():30;
const smooth=(v:number)=>v<=0?0:v>=1?1:v*v*(3-2*v);
export function corner(c:City,e:Exit,at:number,d:number){
  const span=spanOf(e), first=at<span/2;
  const neighbour=c.exits![horizontal(e.side)?(first?3:1):(first?0:2)];
  const gap=Math.min(at,span-at)+d;
  const width=225+36*Math.sin(d*.031+c.seed%37)+20*Math.cos(d*.07);
  return {neighbour,gap,mix:.5*smooth(1-gap/width)};
}
// A low, scalloped shelf instead of a vertical diagonal cut into the sea.
function shoreDrop(c:City,e:Exit,at:number,d:number){
  const {neighbour,gap}=corner(c,e,at,d);
  if(neighbour.kind!=='ocean'||gap>70)return 0;
  const width=46+14*Math.sin(d*.033+c.seed%97);
  return 2.4*smooth(1-gap/width)*smooth((d-startOf(c))/65);
}
const rise:Record<Boundary,number>={mountains:36,forest:7,prairie:2.4,desert:14,ocean:0};
// Terrain rows and their common diagonal are shared by rendering and tire contact.
export const rowStep=10;
export const columns=(e:Exit,left:boolean)=>Math.ceil((left?e.at:spanOf(e)-e.at)/12);
export function station(e:Exit,d:number,left:boolean,i:number){
  const lane=center(e,d),u=i/columns(e,left);
  return left?-d+u*(lane-16+d):lane+16+u*(spanOf(e)+d-lane-16);
}
export function borderHeight(c:City,e:Exit,at:number,d:number){
  const start=startOf(c);
  if(e.kind==='ocean'||d<=start||Math.abs(at-center(e,d))<14)return 0;
  const a=start+rowStep*Math.floor((d-start)/rowStep),b=a+rowStep,t=(d-a)/rowStep;
  const left=at<center(e,d),n=columns(e,left);
  const x0=station(e,a,left,0),x1=station(e,b,left,0);
  const w0=(station(e,a,left,n)-x0)/n,w1=(station(e,b,left,n)-x1)/n;
  const width=w0*(1-t)+w1*t;
  const u=(at-x0*(1-t)-x1*t)/width;
  if(u<0||u>n)return 0;
  const i=Math.min(n-1,Math.floor(u)),r=(u-i)*width;
  const h=(row:number,col:number)=>borderVertex(c,e,station(e,row,left,col),row);
  const lo=h(a,i+1),hi=h(b,i);
  // From the left edge to the diagonal, then from the diagonal to the right edge.
  if(r<=(1-t)*w0)return hi*t+lo*(r/w0)+h(a,i)*(1-t-r/w0);
  const k=(width-r)/w1;
  return lo*(1-t)+hi*k+h(b,i+1)*(t-k);
}
export function borderVertex(c:City,e:Exit,at:number,d:number){
  if(e.kind==='ocean'||d<=startOf(c))return 0;
  const lateral=Math.abs(at-center(e,d));
  if(lateral<24)return 0;
  const {neighbour,gap,mix}=corner(c,e,at,d);
  const {x,y}=point(e.side,at,d),seed=c.seed%811;
  const relief=rise[e.kind]*(1-mix)+rise[neighbour.kind]*mix;
  // Soften short ripples on open grazing land.
  const grass=.48+.24*Math.sin(x*.016+seed)+.2*Math.cos(y*.021-seed)+.07*Math.cos((x+y)*.039);
  const rough=.5+.23*Math.sin(x*.023+seed)+.19*Math.cos(y*.031-seed)+.08*Math.cos((x+y)*.089);
  const wave=(e.kind==='prairie'?grass:rough)*(1-mix)+(neighbour.kind==='prairie'?grass:rough)*mix;
  const coast=neighbour.kind==='ocean'?smooth(gap/80):1;
  const bank=c.geography?.valley?smooth((-riverDistance(c,x,y)-7)/46):1;
  return bank*relief*wave*coast*smooth((d-startOf(c))/120)*smooth((lateral-24)/94)-(c.geography?.edges?shoreDrop(c,e,at,d):0);
}
