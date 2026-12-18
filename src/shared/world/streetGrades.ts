import {reliefOf} from './districtRelief';
import {yardDrive} from './pavement';
import type { CityMap } from './city';
import type { City } from './cityTypes';
import { SIDEWALK_W } from './cityTypes';
import { UNIVERSE } from '../packs';
import { easeGrade } from './alignment';

// Roll the four approaches into a level junction. Stop inside the existing
// public right of way. Every home, garage and interior keeps its level pad.
export interface GradeSite { node:number; x:number; y:number; halfX:number; halfY:number; rise:number; walls:number }
export const RUN=42, LANDING=12, STEP=2;
const wallBit=(x:number,y:number,vertical:boolean)=>1<<((x>0?1:0)+(y>0?2:0)+(vertical?4:0));
export const TOE=2.35, CAP=2.8, GUTTER=.36;
const cache=new WeakMap<City,StreetGrades>();
const key=(x:number,y:number)=>Math.floor(x/64)+Math.floor(y/64)*65536;
export class StreetGrades {
  readonly district;
  readonly sites:GradeSite[]=[];
  private cells=new Map<number,GradeSite[]>();
  constructor(map:CityMap){
    const c=map.city;
    this.district=reliefOf(c);
    if(this.district?.mountains)return;
    if(c.landscape?.elevation===0||UNIVERSE.id!=='bayhaven'||c.authored||c.terrain||!c.nodes)return;
    for(const n of c.nodes){
      const {x,y}=n;
      if(n.segs.length!==4||n.wh<10||n.wv<10||n.wh>16||n.wv>16)continue;
      if(c.ways.some(w=>Math.abs((w.axis==='v'?x:y)-w.pos)<RUN+8))continue;
      if(this.sites.some(s=>Math.abs(x-s.x)<2*RUN+2&&Math.abs(y-s.y)<2*RUN+2))continue;
      // Exclude special sites and merged blocks. Require the full footprint
      // in four separate residential blocks, including on legacy layouts.
      const halfX=n.wv/2,halfY=n.wh/2;
      let ok=true,walls=0;
      for(const i of [-1,1])for(const j of [-1,1]){
        const b=map.blockAt(x+i*RUN,y+j*RUN),r=b?.rect;
        if(!b||!r||b.court||!b.lots.length||b.lots.some(l=>c.lots[l].use!=='yard')||
           Math.abs((i<0?r.x1:r.x0)-x-i*halfX)>.01||Math.abs((j<0?r.y1:r.y0)-y-j*halfY)>.01){ok=false;continue;}
        // Batter the back of the walk against a level foundation only on
        // side yards. Leave garage access and front walks unobstructed.
        for(const vertical of [false,true]){
          const side=vertical?(i<0?1:3):(j<0?2:0);
          if(b.lots.some(id=>c.lots[id].front===side&&yardDrive(c.lots[id])))continue;
          walls|=wallBit(i,j,vertical);
        }
      }
      if(!ok)continue;
      const rise=((c.landscape?.elevation??65)/65)*(this.sites.length%2===0?1:-1)*(.48+.18*(.5+.5*Math.cos(c.seed+x*.05+y*.027)));
      const site={node:n.id,x,y,halfX,halfY,rise,walls};
      this.sites.push(site);
      for(let i=Math.floor((x-RUN)/64);i<=Math.floor((x+RUN)/64);i++)
        for(let j=Math.floor((y-RUN)/64);j<=Math.floor((y+RUN)/64);j++){
          const k=i+j*65536,cell=this.cells.get(k)??[];
          cell.push(site);this.cells.set(k,cell);
        }
    }
  }
  // Heights on the grid before bending, and at physical world coordinates.
  survey(x:number,y:number){
    return this.height(x,y)+(this.district?.height(x,y)??0);
  }
  surface(x:number,y:number){
    const p=this.district?.transform(x,y,true);
    return p?this.survey(p.x,p.y):this.survey(x,y);
  }
  height(x:number,y:number){
    const sites=this.cells.get(key(x,y));
    if(sites)for(const s of sites){
      const a=Math.abs(x-s.x),b=Math.abs(y-s.y),d=Math.max(a,b);
      if(d>=RUN)continue;
      const yard=Math.min(a-s.halfX,b-s.halfY);
      if(yard>=SIDEWALK_W)return 0;
      const t=Math.max(0,(d-LANDING)/(RUN-LANDING));
      const z=s.rise*(1-easeGrade(t));
      // A shallow V drain outside the travel lane dies out before the crossing.
      if(yard<=0){
        const notch=Math.max(0,1-Math.abs(yard+GUTTER)/GUTTER);
        return z-.065*notch*Math.max(0,Math.min(1,(d-LANDING)/4,(RUN-d)/4));
      }
      const flat=1-yard/SIDEWALK_W;
      if(d<=LANDING||!(s.walls&wallBit(x-s.x,y-s.y,b>a)))return z*flat;
      const weight=Math.min(1,(d-LANDING)/6);
      const retained=Math.min(1,Math.max(0,(CAP-yard)/(CAP-TOE)));
      return z*(flat+.75*weight*(retained-flat));
    }
    return 0;
  }
  // Split both the overview and close-up polygons at identical stations.
  cuts(x:number,y:number,size:number){
    const xs=new Set<number>(),ys=new Set<number>();
    for(const s of this.sites){
      if(s.x+RUN<=x||s.x-RUN>=x+size||s.y+RUN<=y||s.y-RUN>=y+size)continue;
      for(const sign of [-1,1]){
        for(let d=LANDING;d<=RUN;d+=STEP){xs.add(s.x+sign*d);ys.add(s.y+sign*d);}
        for(const d of [-2*GUTTER,-GUTTER,0,1,2,TOE,CAP,SIDEWALK_W]){
          xs.add(s.x+sign*(s.halfX+d));ys.add(s.y+sign*(s.halfY+d));
        }
      }
    }
    this.district?.cuts(x,y,size,xs,ys);
    const within=(set:Set<number>,a:number)=>[...set].filter(t=>t>a&&t<a+size).sort((a,b)=>a-b);
    return {xs:within(xs,x),ys:within(ys,y)};
  }
}
export function streetGrades(map:CityMap){
  let g=cache.get(map.city);
  if(!g){g=new StreetGrades(map);cache.set(map.city,g);}
  return g;
}
