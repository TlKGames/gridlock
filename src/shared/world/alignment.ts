// Plan distance is measured in horizontal meters. A road lane, channel bank
// or tide contour is an offset from the same centerline used for queries.
export interface Control { x:number; y:number; z:number }
interface Station extends Control { distance:number }
export const easeGrade=(t:number)=>t*t*(3-2*t);
const clamp=(t:number)=>Math.max(0,Math.min(1,t));

/** Sample chained cubic Beziers. Every three new controls add one span.
 * Stations use cumulative plan length, so equal-distance signs, posts and
 * bank samples don't bunch up near control points. Positive offset is left
 * of travel in Cartesian coordinates (+y for eastbound travel). */
export class Alignment {
  private points:Station[]=[];
  readonly length:number;

  constructor(controls:readonly Control[],step=1){
    if(controls.length<4||(controls.length-1)%3||!Number.isFinite(step)||step<=0||
       controls.some(p=>![p.x,p.y,p.z].every(Number.isFinite)))throw Error('Invalid alignment');
    let length=0;
    this.points.push({...controls[0],distance:0});
    for(let i=0;i+3<controls.length;i+=3){
      const a=controls[i],b=controls[i+1],c=controls[i+2],d=controls[i+3];
      const span=(p:Control,q:Control)=>Math.hypot(q.x-p.x,q.y-p.y);
      // Three times the longest control leg bounds the derivative.
      const n=Math.max(4,Math.ceil(3*Math.max(span(a,b),span(b,c),span(c,d))/step));
      if(n>100000)throw Error('Alignment resolution too fine');
      for(let j=1;j<=n;j++){
        const t=j/n,u=1-t;
        const value=(k:keyof Control)=>u**3*a[k]+3*u*u*t*b[k]+3*u*t*t*c[k]+t**3*d[k];
        const x=value('x'),y=value('y'),z=value('z'),p=this.points[this.points.length-1];
        const ds=Math.hypot(x-p.x,y-p.y);
        if(ds<1e-9)throw Error('Zero-length alignment segment');
        length+=ds;
        this.points.push({x,y,z,distance:length});
      }
    }
    this.length=length;
  }

  at(distance:number,offset=0){
    const s=Math.min(this.length,Math.max(0,distance));
    let lo=0,hi=this.points.length-1;
    while(hi-lo>1){
      const mid=(lo+hi)>>1;
      if(this.points[mid].distance<=s)lo=mid;else hi=mid;
    }
    const a=this.points[lo],b=this.points[hi],ds=b.distance-a.distance;
    const dx=(b.x-a.x)/ds,dy=(b.y-a.y)/ds,grade=(b.z-a.z)/ds;
    return {distance:s,x:a.x+dx*(s-a.distance)-dy*offset,y:a.y+dy*(s-a.distance)+dx*offset,
      z:a.z+grade*(s-a.distance),dx,dy,grade};
  }

  project(x:number,y:number){
    let best=Infinity,distance=0,offset=0;
    for(let i=1;i<this.points.length;i++){
      const a=this.points[i-1],b=this.points[i],dx=b.x-a.x,dy=b.y-a.y;
      const u=x-a.x,v=y-a.y,ds=b.distance-a.distance;
      const t=clamp((u*dx+v*dy)/(ds*ds));
      const d2=(u-t*dx)**2+(v-t*dy)**2;
      if(d2<best){best=d2;distance=a.distance+t*ds;offset=(v*dx-u*dy)/ds;}
    }
    return {...this.at(distance),offset,separation:Math.sqrt(best)};
  }
}
