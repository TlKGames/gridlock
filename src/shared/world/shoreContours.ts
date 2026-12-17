// Distances are meters along the original quay. Keep the quay, bridge abutments,
// landing decks and beach ends fixed, so old city plans need no new coordinates.
import type { Beach } from './beaches';
import type { CityMap } from './city';
import { Alignment, easeGrade } from './alignment';

const fade=(x:number)=>easeGrade(Math.max(0,Math.min(1,x)));

// Chained cubics with horizontal tangents at each extremum. Resample once
// onto uniform stations so hull and foot probes need no curve search.
function profile(length:number,values:number[],count:number){
  const span=length/(values.length-1);
  const controls=[{x:0,y:values[0],z:0}];
  for(let i=1;i<values.length;i++){
    controls.push({x:(i-2/3)*span,y:values[i-1],z:0},
      {x:(i-1/3)*span,y:values[i],z:0},{x:i*span,y:values[i],z:0});
  }
  const path=new Alignment(controls,.75);
  const samples=new Float32Array(count+1);
  let distance=0;
  for(let i=0;i<=count;i++){
    const x=i*length/count;
    let p=path.at(distance);
    for(let j=0;j<4&&Math.abs(x-p.x)>.0001;j++){
      distance+=(x-p.x)/p.dx;
      p=path.at(distance);
    }
    samples[i]=p.y;
  }
  return samples;
}
function sample(values:Float32Array,u:number){
  const k=Math.max(0,Math.min(values.length-1,u)),i=Math.min(values.length-2,Math.floor(k));
  return values[i]+(values[i+1]-values[i])*(k-i);
}

const beaches=new WeakMap<Beach,ReturnType<typeof makeBeach>>();
function makeBeach(b:Beach){
  const r=b.rect, horizontal=b.shore==='n'||b.shore==='s';
  const length=horizontal?r.x1-r.x0:r.y1-r.y0,depth=horizontal?r.y1-r.y0:r.x1-r.x0;
  const start=horizontal?r.x0:r.y0;
  const sign=b.shore==='n'||b.shore==='w'?-1:1;
  const base=horizontal?(sign<0?r.y1:r.y0):(sign<0?r.x1:r.x0);
  const amp=Math.min(10,Math.max(0,(length-60)*.065),depth*.31)*(b.curvature??100)/100;
  const left=Math.sin(start*1.47)>0;
  const shape=profile(length,[0,-.38,1,.33,0,-.57,-.8,.26,0].map((v,i)=>
    v*amp*(.84+.16*Math.sin(start+i*4.1))),Math.ceil(length/2)*2);
  shape[0]=shape[shape.length-1]=shape[(shape.length-1)/2]=0;
  const reach=(u:number)=>depth+sample(shape,(left?u:length-u)*(shape.length-1)/length);
  const at=(u:number,out:number):[number,number]=>horizontal?[start+u,base+sign*out]:[base+sign*out,start+u];
  return {horizontal,start,base,sign,length,depth,reach,at};
}
export function beachContour(b:Beach){
  let frame=beaches.get(b);
  if(!frame){frame=makeBeach(b);beaches.set(b,frame);}
  return frame;
}

const channels=new WeakMap<CityMap,Channel>();
export function channelOf(map:CityMap){
  let c=channels.get(map);
  if(!c){c=new Channel(map);channels.set(map,c);}
  return c;
}

class Channel {
  readonly step:number;
  readonly count:number;
  private north:Float32Array;
  private south:Float32Array;
  private origin:number;
  constructor(map:CityMap){
    const {lo,hiX,river}=map.shore;
    this.origin=lo;
    const length=hiX-lo,n=this.count=Math.ceil(length/5);
    this.step=length/n;
    this.north=new Float32Array(n+1);
    this.south=new Float32Array(n+1);
    if(!river||map.city.authored||map.city.edge!=='sea')return;
    const turns=Math.ceil(length/155);
    const seed=map.city.seed;
    const bend=profile(length,Array.from({length:turns+1},(_,i)=>
      (i%2?1:-1)*(.76+.23*Math.sin(seed+i*37))),n);
    const capacity=Math.min(15,(river.y1-river.y0)*.27)*(map.city.landscape?.river??100)/100;
    const openings=[...map.docks,...map.marinaGaps];
    for(let i=0;i<=n;i++){
      const x=lo+i*this.step;
      let clear=fade((Math.min(x-lo,hiX-x)-44)/55);
      for(const b of map.city.bridges)clear=Math.min(clear,fade((Math.max(b.x0-x,x-b.x1)-10)/44));
      for(const side of [1,-1]){
        const line=side===1?river.y0:river.y1;
        let room=clear;
        for(const d of openings)if(d.y0<=line+2&&d.y1>=line-2)
          room=Math.min(room,fade((Math.max(d.x0-x,x-d.x1)-17)/37));
        const bar=.5+.5*side*bend[i];
        const ripple=.88+.08*Math.sin(x*.057+seed)+.04*Math.cos(x*.13+side);
        (side===1?this.north:this.south)[i]=capacity*room*bar*ripple;
      }
    }
  }
  // Scale the full bank profile, including the submerged toe.
  scale(x:number,north:boolean){
    return 1+sample(north?this.north:this.south,(x-this.origin)/this.step);
  }
}
