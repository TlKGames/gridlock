import type { PaintContext } from './paintCanvas';
import type { City } from '../../shared/world/cityTypes';
import { survey,side,station,stopDistance,crossing,outward,ABUTMENT,type Patch,type Section } from '../../shared/world/roadSurface';
import { hasStopSign } from '../../shared/world/traffic';

type Visible=(left:number,top:number,right:number,bottom:number)=>boolean;
export const STREET='#3b3e43',ARTERIAL='#36393e';
export const WHITE='#e8e6df',YELLOW='#e2b93b';

// A single nonzero-winding fill prevents antialiasing seams at shared
// edges. Walks go down first so they never cap a crossing street.
export function surfacePaint(ctx:PaintContext,c:City,visible:Visible,walk:boolean){
  const plan=survey(c);
  const fill=(list:Patch[],color:string)=>{
    ctx.beginPath();
    for(const p of list){
      if(!visible(p.x0,p.y0,p.x1,p.y1))continue;
      const [a,...rest]=p.points;
      ctx.moveTo(a.x,a.y);
      for(const q of rest)ctx.lineTo(q.x,q.y);
      ctx.closePath();
    }
    ctx.fillStyle=color;ctx.fill();
  };
  if(walk)fill(plan.walks,'#aaa598');
  else fill(plan.patches,STREET);
}

export function paintCorridors(ctx:PaintContext,c:City,visible:Visible){
  ctx.save();
  ctx.lineJoin='round';
  for(const r of survey(c).roads.values()){
    const {seg:s,start,end,length}=r;
    if(!visible(Math.min(s.x0,s.x1)-14,Math.min(s.y0,s.y1)-14,Math.max(s.x0,s.x1)+14,Math.max(s.y0,s.y1)+14))continue;
    const t0=start.trim+crossing(s,c.nodes[s.a],start.trim);
    const t1=length-end.trim-crossing(s,c.nodes[s.b],end.trim);
    const ranges=s.bridge?[[t0,ABUTMENT],[length-ABUTMENT,t1]]:[[t0,t1]];
    for(const [a,b] of ranges){
      if(b<=a)continue;
      const points=[station(r,a),...r.rows.filter(p=>p.at>a&&p.at<b),station(r,b)];
      const stripe=(distance:(p:Section)=>number,color:string,width:number)=>{
        ctx.beginPath();
        for(const p of points){
          const q=side(p,distance(p));
          if(p===points[0])ctx.moveTo(q.x,q.y);else ctx.lineTo(q.x,q.y);
        }
        ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();
      };
      for(const sign of [-1,1]){
        for(const delta of [-.85,.85])stripe(()=>sign*(1.8+delta),'rgba(0,0,0,.06)',.55);
        stripe(p=>sign*(p.half-.14),'rgba(0,0,0,.16)',.26);
        stripe(p=>sign*(p.half-.4),WHITE,.16);
        // Drain slots sit between the edge stripe and curb, away from crossings.
        for(let t=a+8+(s.id%19);t<b-3;t+=34){
          ctx.beginPath();
          for(let i=0;i<5;i++){
            const row=station(r,t+.13*i);
            const p=side(row,sign*(row.half-.27)),q=side(row,sign*(row.half-.03));
            ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);
          }
          ctx.strokeStyle='#22252a';ctx.lineWidth=.07;ctx.stroke();
        }
        stripe(p=>{
          const inset=start.transition?.lanes===1?p.at/start.run:end.transition?.lanes===1?(length-p.at)/end.run:1;
          return sign*.2*Math.min(1,inset);
        },YELLOW,.15);
      }
    }
    // A fading outer lane merges into the continuous inner lane.
    for(const joint of [start,end]){
      if(joint.transition?.lanes!==2)continue;
      for(let t=1;t<joint.run*.59;t+=5){
        const p=station(r,joint===start?t:length-t),q=station(r,joint===start?t+2:length-t-2);
        for(const sign of [-1,1]){
          const a=side(p,sign*3.6),b=side(q,sign*3.6);
          ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);
          ctx.strokeStyle=WHITE;ctx.lineWidth=.15;ctx.stroke();
        }
      }
    }
    if(t1-t0<1)continue;
    for(const first of [true,false]){
      const node=c.nodes[first?s.a:s.b];
      const base=first?start.trim:end.trim;
      if(crossing(s,node,base)){
        const at=first?base+.2:length-base-.2,dir=first?1:-1;
        ctx.beginPath();
        for(let u=-s.width/2+.8;u<s.width/2-.5;u+=1.2){
          const a=side(station(r,at),u),b=side(station(r,at+dir*2.4),u);
          ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);
        }
        ctx.strokeStyle='#d1cfc9';ctx.lineWidth=.6;ctx.stroke();
      }
      if(!hasStopSign(node,s.axis)&&!node.lights)continue;
      const t=first?t0+.2:t1-.2,p=station(r,t),sign=first?-1:1;
      const a=side(p,sign*.3),b=side(p,sign*3.6);
      ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);
      ctx.strokeStyle=WHITE;ctx.lineWidth=.4;ctx.stroke();
    }
  }
  // Lane arrows use the same heading threshold as the traffic planner.
  for(const n of c.nodes){
    if(n.segs.length<3||!visible(n.x-35,n.y-35,n.x+35,n.y+35))continue;
    for(const id of n.segs){
      const s=c.segs[id];
      if(s.lanes!==2||s.bridge)continue;
      const back=stopDistance(c,s,n);
      if(back===undefined||back+10>Math.hypot(s.x1-s.x0,s.y1-s.y0)/2)continue;
      const u=outward(s,n);
      for(const turn of [-1,1]){
        const dirs=new Set<number>();
        for(const k of n.segs)if(k!==id&&!c.segs[k].alley&&!c.segs[k].trail){
          const v=outward(c.segs[k],n);
          if(-u.x*v.x-u.y*v.y>.87)dirs.add(0);
          else if((u.y*v.x-u.x*v.y)*turn>0)dirs.add(turn);
        }
        if(!dirs.has(turn))continue;
        const lane=turn<0?1.8:5.4;
        const mark=(d:number,o:number,move=false)=>{
          const x=n.x+(back+d)*u.x+(lane+o)*u.y,y=n.y+(back+d)*u.y-(lane+o)*u.x;
          if(move)ctx.moveTo(x,y);else ctx.lineTo(x,y);
        };
        ctx.strokeStyle=WHITE;ctx.lineWidth=.19;ctx.beginPath();
        mark(8,0,true);mark(5,0);mark(5,turn);
        mark(5.45,.5*turn,true);mark(5,turn);mark(4.55,.5*turn);
        if(dirs.has(0)){
          mark(5,0,true);mark(3.4,0);
          mark(4,.45,true);mark(3.4,0);mark(4,-.45);
        }
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}
