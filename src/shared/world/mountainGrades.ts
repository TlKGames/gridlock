import type { Rect } from '../math';
import { ZONES } from '../packs';
import type { CityMap } from './city';
import { LAND0, MAP_W, MAP_H } from './worldSpec';
import { project, station, survey } from './roadSurface';
import { yardBack, COPING } from './yardLayout';
import { rinks } from './rinks';
import { vnoise } from './relief';

// One fixed lattice for the simulation, streamed pavement and distant atlas.
// A sample at runtime is just a triangle lookup, independent of road count.
export const GRID = 4;
const clamp = (u:number) => Math.max(0, Math.min(1,u));

export class MountainGrades {
  readonly cols = 1 + Math.ceil(MAP_W/GRID);
  readonly rows = 1 + Math.ceil(MAP_H/GRID);
  readonly z = new Float32Array(this.cols*this.rows);

  constructor(map:CityMap, strength:number) {
    const c = map.city, {cols:w, rows:h, z} = this;
    const size = z.length;
    const fixed = new Uint8Array(size);
    function visit(r:Rect, pad:number, fn:(i:number,x:number,y:number)=>void) {
      const a=Math.max(0,Math.floor((r.x0-pad)/GRID)), b=Math.min(w-1,Math.ceil((r.x1+pad)/GRID));
      const top=Math.max(0,Math.floor((r.y0-pad)/GRID)), bottom=Math.min(h-1,Math.ceil((r.y1+pad)/GRID));
      for(let j=top;j<=bottom;j++)for(let k=a;k<=b;k++)fn(j*w+k,k*GRID,j*GRID);
    }
    const protect=(r:Rect,pad=6)=>visit(r,pad,i=>{fixed[i]=1;});
    const margin=LAND0+20;
    for(let j=0;j<h;j++)for(let k=0;k<w;k++){
      const x=k*GRID,y=j*GRID;
      if(Math.min(x,y,MAP_W-x,MAP_H-y)<=margin)fixed[j*w+k]=1;
    }
    // Water, bridge abutments, runways, stadiums and viaduct clearances
    // retain their original datum, including the highways at the map seam.
    if(map.river)protect(map.river,26);
    for(const p of c.geography?.valley?.channel??[]){
      const d=p.radius+15;
      visit({x0:p.x,x1:p.x,y0:p.y,y1:p.y},d,(i,x,y)=>{
        if((x-p.x)**2+(y-p.y)**2<=d*d)fixed[i]=1;
      });
    }
    for(const r of [...c.ponds,...c.inland??[]])protect(r,10);
    for(const a of c.ways)protect(a.axis==='v'?{x0:a.pos,x1:a.pos,y0:0,y1:MAP_H}:
      {y0:a.pos,y1:a.pos,x0:0,x1:MAP_W},16);
    for(const b of c.blocks)if(b.court||b.reserve!==undefined||b.campus!==undefined||b.square!==undefined||
      ['airport','base','harbour'].includes(ZONES[b.zone]?.id))protect(b.rect);
    for(const a of [...c.circuits??[],...c.walled??[],...c.grounds??[]])protect(c.lots[a.lot].rect);
    for(const rink of rinks(c))protect(c.lots[rink.lot].rect);
    for(const f of c.farms??[])if(f.yard)protect(f.yard);
    for(const s of c.segs)if(s.bridge)protect({x0:Math.min(s.x0,s.x1),x1:Math.max(s.x0,s.x1),
      y0:Math.min(s.y0,s.y1),y1:Math.max(s.y0,s.y1)},12);

    // A pair of chamfer sweeps propagates the maximum permitted rise away
    // from lower ground. Open hills can climb much faster than streets.
    function limit(z:Float32Array,step:number) {
      const diag=step*Math.SQRT2;
      for(const d of [1,-1]){
        const dy=d*w;
        for(let j=1;j<h-1;j++)for(let k=1;k<w-1;k++){
          const i=d===1?j*w+k:size-1-j*w-k;
          z[i]=Math.min(z[i],z[i-d]+step,z[i-dy]+step,z[i-dy-d]+diag,z[i-dy+d]+diag);
        }
      }
    }
    for(let i=0;i<size;i++)z[i]=fixed[i]?0:1000;
    limit(z,.084*GRID);
    const roads=survey(c).roads;
    const profiles=c.segs.map(s=>{
      const road=roads.get(s.id), len=Math.hypot(s.x1-s.x0,s.y1-s.y0);
      const landing=(id:number,through?:boolean,trim=0)=>through?0:
        Math.min(.48*len,Math.max(trim+3,c.nodes[id].wh/2+4,c.nodes[id].wv/2+4));
      const start=landing(s.a,road?.start.through,road?.start.trim);
      const end=landing(s.b,road?.end.through,road?.end.trim);
      const run=Math.max(.01,len-start-end);
      return {s,road,len,start,run};
    });
    // Solve a common elevation at each junction. Short segments on a long
    // curve share the climb instead of restarting a ramp at every vertex.
    const levels=c.nodes.map(n=>Math.max(0,this.height(n.x,n.y)-1.4));
    const lane = new Int32Array(size).fill(-1), along=new Float32Array(size);
    const stationAt=new Float32Array(size);
    const distance=new Float32Array(size).fill(Infinity);
    for(const [id,{s,road,len,start,run}] of profiles.entries()){
      const dx=s.x1-s.x0,dy=s.y1-s.y0;
      const r={x0:Math.min(s.x0,s.x1),x1:Math.max(s.x0,s.x1),y0:Math.min(s.y0,s.y1),y1:Math.max(s.y0,s.y1)};
      visit(r,s.width/2+9,(i,x,y)=>{
        const t=clamp(((x-s.x0)*dx+(y-s.y0)*dy)/(len*len));
        const q=road?project(road,x,y):{t:t*len,d2:(x-s.x0-t*dx)**2+(y-s.y0-t*dy)**2};
        const d=Math.sqrt(q.d2)-s.width/2;
        if(d>4||d>=distance[i])return;
        distance[i]=d;
        lane[i]=id;stationAt[i]=q.t;
        const u=clamp((q.t-start)/run);
        // Round off the first and last fifth, with constant grade between.
        along[i]=u<.2?3.125*u*u:u>.8?1-3.125*(1-u)**2:1.25*u-.125;
        if(fixed[i]){
          if(u<1)levels[s.a]=0;
          if(u>0)levels[s.b]=0;
        }
      });
    }
    for(let pass=0;pass<c.nodes.length;pass++){
      let changed=false;
      for(const {s,run} of profiles){
        const rise=run*(s.highway ? .056 : .092);
        if(levels[s.a]>levels[s.b]+rise){levels[s.a]=levels[s.b]+rise;changed=true;}
        if(levels[s.b]>levels[s.a]+rise){levels[s.b]=levels[s.a]+rise;changed=true;}
      }
      if(!changed)break;
    }
    // Touching foundations must move together, even on the coarse mesh.
    const owner=new Int32Array(size).fill(-1);
    const parents=c.buildings.map((_,i)=>i);
    function root(k:number):number {
      while(parents[k]!==k)k=parents[k]=parents[parents[k]];
      return k;
    }
    const foundation=(id:number,r:Rect,pad:number)=>visit(r,pad,i=>{
      if(owner[i]>=0)parents[root(owner[i])]=root(id);
      owner[i]=id;
    });
    for(const [id,b] of c.buildings.entries()){
      foundation(id,b.rect,.3);
      const lot=c.lots[b.lot];
      if(lot?.use==='yard'){
        const pool=yardBack(lot).pool;
        if(pool)foundation(id,pool,COPING);
      }
    }
    for(const o of c.obstacles)if(o.kind==='fountain'||o.kind==='container'){
      const id=parents.length;
      parents.push(id);
      foundation(id,o.rect,.4);
    }
    const pads=new Float32Array(parents.length).fill(Infinity);
    for(let i=0;i<size;i++){
      if(owner[i]>=0){
        const k=owner[i]=root(owner[i]);
        pads[k]=Math.min(pads[k],z[i]);
      }
    }
    const clearance=new Float32Array(size);
    for(let i=0;i<size;i++){
      if(fixed[i])continue;
      if(lane[i]>=0){
        const {a,b}=profiles[lane[i]].s;
        z[i]=levels[a]+(levels[b]-levels[a])*along[i];
      }else if(owner[i]>=0)z[i]=pads[owner[i]];
      else clearance[i]=1000;
    }
    // Keep tall ridges off driveways, parking bays and service yards.
    const developed=new Uint8Array(size);
    for(const lot of c.lots)if(lot.use!=='wild'&&lot.use!=='park'){
      visit(lot.rect,0,i=>{clearance[i]=0;developed[i]=1;});
    }
    limit(clearance,GRID);
    // A foundation occasionally shares a lattice corner with a narrow
    // alley. Project the grade limits through the entire connected pad
    // instead of allowing a single steep triangle beside the kerb.
    const east=new Float32Array(size), south=new Float32Array(size);
    const se=new Float32Array(size), sw=new Float32Array(size);
    function budget(i:number,j:number,x:number,y:number){
      const step=x&&y?GRID*Math.SQRT2:GRID;
      const k=distance[i]<distance[j]?i:j;
      if(distance[k]>3.9)return step*(developed[i]||developed[j] ? .19 : .48);
      const s=profiles[lane[k]].s;
      const along=Math.abs(x*(s.x1-s.x0)+y*(s.y1-s.y0));
      const rise=.01*step+.09*GRID*along/profiles[lane[k]].len;
      return distance[k]>1.6 ? step*.24 : rise;
    }
    for(let i=w+1;i<size-w-1;i++){
      east[i]=budget(i,i+1,1,0);
      south[i]=budget(i,i+w,0,1);
      se[i]=budget(i,i+w+1,1,1);
      sw[i]=budget(i,i+w-1,-1,1);
    }
    function constrain(){
      for(let pass=0;pass<64;pass++){
        let changed=false;
        for(const d of [1,-1]){
          for(let j=w+1;j<size-w-1;j++){
            const i=d>0?j:size-1-j;
            const next=Math.min(z[i],z[i-1]+east[i-1],z[i+1]+east[i],
              z[i-w]+south[i-w],z[i+w]+south[i],z[i-w-1]+se[i-w-1],z[i+w+1]+se[i],
              z[i-w+1]+sw[i-w+1],z[i+w-1]+sw[i]);
            if(next<z[i]-.00001){z[i]=next;changed=true;}
            if(owner[i]>=0)pads[owner[i]]=Math.min(pads[owner[i]],z[i]);
          }
          for(let i=0;i<size;i++)if(owner[i]>=0&&z[i]>pads[owner[i]]){
            z[i]=pads[owner[i]];changed=true;
          }
        }
        if(!changed)break;
      }
    }
    constrain();
    // Restore each surveyed cross-section after cutting for nearby lots.
    // Sample the centreline on both sides of the station to soften crests.
    const smooth=z.slice();
    for(let i=0;i<size;i++)if(lane[i]>=0&&!fixed[i]&&owner[i]<0){
      const {road,s,len}=profiles[lane[i]];
      const t=stationAt[i];
      const sample=(at:number)=>{
        const d=Math.max(0,Math.min(at,len));
        if(road){
          const p=station(road,d);
          return this.height(p.x,p.y);
        }
        return this.height(s.x0+(s.x1-s.x0)*d/len,s.y0+(s.y1-s.y0)*d/len);
      };
      const centre=(sample(t-5)+sample(t)*2+sample(t+5))*.25;
      smooth[i]=z[i]+Math.max(-.14,Math.min(.14,centre-z[i]));
    }
    z.set(smooth);
    constrain();

    // Relax small changes in pitch across the roadbed, never sampling
    // beyond its shoulder. This keeps abrupt kinks out of short curves.
    for(let pass=0;pass<3;pass++){
      smooth.set(z);
      for(let i=w+1;i<size-w-1;i++)if(distance[i]<=0 && !fixed[i] && owner[i]<0){
        const avg=(z[i-w]+z[i+w]+z[i-1]+z[i+1])*.25;
        smooth[i]=z[i]+Math.max(-.04,Math.min(.04,(avg-z[i])*.65));
      }
      z.set(smooth);
    }
    const foot=z.slice();
    // Leave developed blocks alone. Open ground has space for folded
    // ridges, with a rounded toe on the cut and fill beside a road.
    for(let i=0;i<size;i++)if(clearance[i]>0){
      const x=i%w*GRID,y=Math.floor(i/w)*GRID;
      const ridge=1-Math.abs(2*vnoise(x/155,y/155,c.seed+71)-1);
      const shoulder=clamp((clearance[i]-4)/28);
      const amplitude=.28+ridge*ridge*.32+vnoise(x/82,y/82,c.seed+22)*.24;
      z[i]+=clearance[i]*amplitude*shoulder*.84;
    }
    // Round off the cut without eroding the road or lifting the pads.
    for(let pass=0;pass<16;pass++){
      for(let i=w+1;i<size-w-1;i++){
        const avg=(z[i-w]+z[i+w]+z[i-1]+z[i+1])*.25;
        if(clearance[i]>0)smooth[i]=z[i]*.28+avg*.72;
        else if(developed[i]&&!fixed[i]&&lane[i]<0&&owner[i]<0){
          // Soften driveways while keeping the adjoining slab and kerb fixed.
          smooth[i]=Math.min(foot[i]+.12,z[i]*.5+avg*.5);
        }else smooth[i]=z[i];
      }
      z.set(smooth);
    }
    // A soft toe at the edge of the cut prevents a sharp crease where
    // the first row of hillside triangles meets the shoulder.
    for(let i=0;i<size;i++){
      const u=clamp(clearance[i]/16);
      z[i]=(u>0 ? foot[i]+(z[i]-foot[i])*u*(2-u) : z[i])*strength;
    }
  }

  height(x:number,y:number){
    const u=x/GRID,v=y/GRID,a=Math.floor(u),b=Math.floor(v);
    if(a<0||a>=this.cols-1||b<0||b>=this.rows-1)return 0;
    const i=b*this.cols+a,z=this.z,tx=u-a,ty=v-b;
    return tx+ty<=1?z[i]+(z[i+1]-z[i])*tx+(z[i+this.cols]-z[i])*ty:
      z[i+this.cols+1]+(z[i+this.cols]-z[i+this.cols+1])*(1-tx)+(z[i+1]-z[i+this.cols+1])*(1-ty);
  }
}
