import {Rng} from '../../shared/rng';
import {FISH} from '../../shared/fishSpecies';
import {openOcean} from '../../shared/sim/offshore';
import {depthAt} from '../../shared/world/bathymetry';
import {FishModel,fishGeometry,flatFish} from './fishModels';
import {MEAN_SEA,tidal,waterLevel} from '../../shared/world/coastHeight';
import {community} from '../../shared/fishing';
import {DEFAULT_REGION} from '../../shared/regions';
import {affinity,readSite} from '../../shared/fishHabitat';
import { BufferGeometry,DoubleSide,Float32BufferAttribute,Group,Mesh,MeshBasicMaterial,Vector3,type Camera } from 'three';
import type {CityMap} from '../../shared/world/city';
import {waterAt} from '../../shared/world/waterways';

// A two-tone ribbon stays readable against both whitecaps and shadowed piers.
// Width is angular, so the far end does not vanish inside a single pixel.
export class Filament extends Group {
  private a=new Vector3();
  private b=new Vector3();
  private side=new Vector3();
  private strands=[1.9,1].map((width,i)=>{
    const g=new BufferGeometry(),pos=new Float32BufferAttribute(new Float32Array(17*6),3);
    const indices:number[]=[];
    for(let j=0;j<32;j+=2)indices.push(j,j+1,j+2,j+1,j+2,j+3);
    g.setAttribute('position',pos);g.setIndex(indices);
    const m=new Mesh(g,new MeshBasicMaterial({color:i?0xfff5c6:0x0b2431,transparent:true,opacity:i?.98:.62,depthWrite:false,side:DoubleSide}));
    m.frustumCulled=false;m.renderOrder=i+4;this.add(m);
    return {width,pos,m};
  });
  span(camera:Camera,from:Vector3,to:Vector3,sag:number,line:number){
    this.b.subVectors(to,from);
    this.strands[1].m.material.color.set([0xfff5c6,0xc6ff8f,0xe4fbff][line]);
    for(let j=0;j<=16;j++){
      const u=j/16,a=this.a.lerpVectors(from,to,u);
      a.y-=4*u*(1-u)*sag;
      this.side.subVectors(a,camera.position).cross(this.b).normalize();
      const w=.0013*a.distanceTo(camera.position);
      for(const {width,pos} of this.strands){
        const d=width*w;
        pos.setXYZ(j*2,a.x+d*this.side.x,a.y+d*this.side.y,a.z+d*this.side.z);
        pos.setXYZ(j*2+1,a.x-d*this.side.x,a.y-d*this.side.y,a.z-d*this.side.z);
      }
    }
    for(const l of this.strands)l.pos.needsUpdate=true;
  }
}

// The camera only selects which world cells to retain. A cast, turn or
// camera change cannot move a school or reroll its members.
const CELL=7;
function habitat(map:CityMap,gx:number,gy:number){
  const rng=new Rng(map.city.seed^Math.imul(gx,73856093)^Math.imul(gy,19349663));
  if(rng.chance(.38))return;
  // Seed homes, routes and species at a fixed waterline. Only the per-frame
  // visibility and swim height below should follow the current tide.
  const level=tidal(map.city)?MEAN_SEA:undefined;
  const region=map.city.region??DEFAULT_REGION;
  for(let attempt=0;attempt<3;attempt++){
    const x=(gx+rng.next())*CELL,z=(gy+rng.next())*CELL;
    const kind=waterAt(map,x,z,level);
    if(!kind||map.marinaHeight(x,z,level)!==undefined||depthAt(map,x,z,level)<.65)continue;
    const site=readSite(map,region,kind,x,z,level);
    const deep=openOcean(kind,x,z);
    const choices=community(region,kind,site.river,deep).map(({f,weight})=>{
      const match=Math.min(1,site.depth/(f.depth*.3048));
      return {f,w:weight*affinity(f.id,site)*f.rate*match*(f.rare?.35:1)};
    });
    let pick=rng.next()*choices.reduce((sum,o)=>sum+o.w,0);
    const f=choices.find(o=>(pick-=o.w)<0)?.f;
    if(!f)return;
    const species=FISH.indexOf(f),flat=flatFish(species);
    const solitary=flat||['pike','largemouth','channel_cat','lingcod','gar'].includes(f.id);
    const length=rng.range(f.min,f.max)*.0254;
    const radius=Math.max(length*1.6,rng.range(.94,2.35))*(flat?.58:1);
    const heading=rng.range(0,Math.PI*2),cos=Math.cos(heading),sin=Math.sin(heading);
    const path=(a:number,offset:number)=>{
      const u=Math.cos(a)*(radius+offset),v=Math.sin(a)*(.65*radius+offset);
      return {px:x+cos*u-sin*v,pz:z+sin*u+cos*v};
    };
    // Reject routes crossing a bank before creating any render objects.
    const clearance=.18+length*.34;
    let valid=true;
    for(let k=0;k<12;k++){
      const {px,pz}=path(k*Math.PI/6,length*.5);
      if(waterAt(map,px,pz,level)!==kind||map.marinaHeight(px,pz,level)!==undefined||
         depthAt(map,px,pz,level)<clearance*2||deep!==openOcean(kind,px,pz)){
        valid=false;break;
      }
    }
    if(!valid)continue;
    const phase=rng.next()*Math.PI*2,pace=rng.range(.6,1.15)*(flat?.12:.26+length*.72)/radius;
    const depth=rng.range(.22,.94)*Math.min(site.depth,f.depth*.3048);
    const members=Array.from({length:solitary?1:rng.int(2,4)},(_,i)=>({
      phase:phase-i*Math.max(.39,length*1.28/radius),offset:i%2*length*.46,
      length:Math.max(f.min*.0254,length*rng.range(.8,1)),depth:depth+i*.074,
    }));
    return {species,flat,pace,kind,path,heading,radius,members,direction:rng.chance(.5)?1:-1};
  }
}

export class Shoal extends Group {
  private geometries=new Map<number,BufferGeometry>();
  private cells=new Map<string,ReturnType<Shoal['populate']>>();
  private region?:string;
  private gx=NaN;
  private gy=NaN;
  private populate(map:CityMap,x:number,y:number){
    const home=habitat(map,x,y);
    if(!home)return;
    const {species}=home;
    let geo=this.geometries.get(species);
    if(!geo)this.geometries.set(species,geo=fishGeometry(species));
    const members=home.members.map(m=>{
      const fish=new FishModel(species,geo);
      fish.scale.setScalar(m.length);
      this.add(fish);
      return {...m,fish};
    });
    return {...home,members};
  }
  private evict(key:string){
    for(const m of this.cells.get(key)?.members??[]){
      this.remove(m.fish);m.fish.material.dispose();
    }
    this.cells.delete(key);
  }
  dispose(){
    for(const key of this.cells.keys())this.evict(key);
    for(const geo of this.geometries.values())geo.dispose();
    this.geometries.clear();
    this.removeFromParent();
  }
  nearby(map:CityMap,eye:Vector3,time:number){
    const gx=Math.floor(eye.x/CELL),gy=Math.floor(eye.z/CELL);
    if(this.region!==map.city.region||gx!==this.gx||gy!==this.gy){
      this.gx=gx;this.gy=gy;
      const keep=new Set<string>();
      for(let x=gx-2;x<=gx+2;x++)for(let y=gy-2;y<=gy+2;y++){
        const key=x+','+y;
        keep.add(key);
        if(!this.cells.has(key)||this.region!==map.city.region){
          this.evict(key);this.cells.set(key,this.populate(map,x,y));
        }
      }
      for(const key of this.cells.keys())if(!keep.has(key))this.evict(key);
      this.region=map.city.region;
    }
    for(const home of this.cells.values())if(home)for(const m of home.members){
      const {fish,offset,length}=m,a=m.phase+time*home.pace*home.direction;
      const {px,pz}=home.path(a,offset);
      const range=Math.hypot(px-eye.x,pz-eye.z);
      fish.visible=range<13&&waterAt(map,px,pz)===home.kind&&map.marinaHeight(px,pz)===undefined;
      if(!fish.visible)continue;
      const h=depthAt(map,px,pz),margin=.12+length*.34;
      if(h<margin*2){fish.visible=false;continue;}
      const d=home.flat?h-.115-length*.07:Math.min(h-margin,Math.max(margin,m.depth+.08*Math.sin(3*a)));
      fish.position.set(px,waterLevel(map,px,pz)-d,pz);
      fish.rotation.y=(home.direction<0?Math.PI:0)-home.heading-Math.atan2(Math.cos(a)*(.65*home.radius+offset),-Math.sin(a)*(home.radius+offset));
      fish.swim(m.phase+time*(home.flat?2:5+home.pace*6));
    }
  }
}
