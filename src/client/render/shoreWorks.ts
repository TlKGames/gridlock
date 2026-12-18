import { riverDistance } from '../../shared/world/watershed';
import { defense } from '../../shared/world/flood';
import {channelOf} from '../../shared/world/shoreContours';
import * as THREE from 'three';
import type {CityMap} from '../../shared/world/city';
import {beachBed,MEAN_SEA,TIDE_RANGE,BANK,armored} from '../../shared/world/coastHeight';
import {Rng} from '../../shared/rng';
import {Batch,lambert,UNIT} from './instancing';

// Tileable weathering, sampled in world meters. Mips keep distant grains stable.
export function shoreGrain(seed:number){
  const n=128,pixels=new Uint8Array(n*n*4),rng=new Rng(seed);
  for(let i=0;i<n*n;i++){
    const grain=rng.range(156,254);
    pixels.set([grain,grain,grain,255],i*4);
  }
  const t=new THREE.DataTexture(pixels,n,n);
  t.wrapS=t.wrapT=THREE.RepeatWrapping;t.generateMipmaps=true;
  t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.needsUpdate=true;
  return t;
}

export function shoreWorks(scene:THREE.Scene,map:CityMap){
  const {lo,hiX,hiY,river}=map.shore;
  const base=MEAN_SEA-TIDE_RANGE-.52,rng=new Rng(map.city.seed^8127);
  const concrete=new THREE.MeshLambertMaterial({map:shoreGrain(526),side:THREE.DoubleSide,vertexColors:true});
  const walls=new Batch(UNIT.box(),lambert(),{cast:false,receive:true});
  const rock=new THREE.DodecahedronGeometry(.53).translate(0,.5,0);
  const stones=new Batch(rock,lambert(),{cast:false,receive:true});
  const piles=new Batch(UNIT.cyl(8),lambert());
  const colors=['#88847a','#736c60','#605e57','#918c80','#565b59'];
  function bank(horizontal:boolean,line:number,sign:number,a:number,b:number,riverBank=false){
    if(b<=a)return;
    const point=(u:number,d:number)=>horizontal?[u,line+sign*d]:[line+sign*d,u];
    const solid=(u:number,d:number,z:number,w:number,h:number,l:number,color:string)=>{
      const [x,y]=point(u,d);walls.add(x,z,y,horizontal?w:l,h,horizontal?l:w,color);
    };
    // Continuous footing under the edge of the walk, including below docks.
    if(!map.city.geography?.valley)solid((a+b)/2,-.09,base,b-a,-base,.18,'#666460');
    const positions:number[]=[],uv:number[]=[],rgb:number[]=[],indices:number[]=[];
    const bays=Math.ceil((b-a)/5);
    for(let i=0;i<bays;i++){
      const start=a+i*(b-a)/bays,end=a+(i+1)*(b-a)/bays,mid=(start+end)/2;
      const [x,y]=point(mid,.12);
      if(map.city.geography?.valley){
        if(riverDistance(map.city,x,y)>-10)continue;
        solid(mid,-.09,base,end-start,-base,.18,'#666460');
      }
      if(beachBed(map.city,x,y)!==undefined)continue;
      const slope=riverBank&&armored(map,mid,y);
      const [kind,crest]=defense(map,x,y,riverBank);
      if(kind==='wall'||kind==='levee'){
        const w=end-start-.024;
        solid(mid,-.13,0,w,crest-.06,.28,kind==='wall'?'#7b8382':'#767969');
        solid(mid,-.13,crest-.06,w,.06,.32,'#b5b29e');
      }
      const profile:ReadonlyArray<readonly [number,number,string]>=slope?BANK:
        [[.02,0,'#cbc6b6'],[.02,-.38,'#aaa69b'],[.02,-.69,'#88867b'],[.02,-.93,'#576052'],[.02,base,'#39443f']];
      const width=(u:number)=>slope?channelOf(map).scale(u,sign>0):1;
      // Refine only the steep transitions beside landings. A single diagonal
      // across a widening toe can otherwise stick through the waterline.
      const a0=width(start),a1=width(end);
      const steps=Math.max(1,Math.ceil(6*Math.abs(a1-a0)/Math.min(a0,a1)));
      const startVertex=positions.length/3;
      for(const [d,z,tint] of profile){
        const c=new THREE.Color(tint).multiplyScalar(rng.range(.91,1.08));
        for(let s=0;s<=steps;s++){
          const u=start+(end-start)*s/steps,out=d*(a0+(a1-a0)*s/steps);
          const [px,py]=point(u,out);
          positions.push(px,z,py);uv.push(u*.48,z*.73+out*.33);rgb.push(c.r,c.g,c.b);
        }
      }
      for(let j=0;j<profile.length-1;j++)for(let s=0;s<steps;s++){
        const k=startVertex+(steps+1)*j+s,next=k+steps+1;
        indices.push(k,k+1,next,next,k+1,next+1);
      }
      solid(mid,.045,-.16,end-start-.022,.175,.24,'#b9b6a8');
      if(slope){
        for(let u=start;u<end;u+=rng.range(.48,.8)){
          const [px,py]=point(u,rng.range(.66,1)*width(u));
          stones.add(px,-1.22,py,rng.range(.5,.93),rng.range(.55,.94),rng.range(.47,.84),rng.pick(colors),rng.range(0,3));
        }
      }else if(!map.onDock(x,y)){
        solid(start,.025,-1.38,.034,1.24,.055,'#4e514e');
        if(i%4===1){
          // Vertical rubber fenders with steel mounting straps.
          solid(mid,.107,-1.43,.31,1.21,.23,'#303633');
          for(const z of [-.35,-1.12])solid(mid,.115,z,.34,.068,.25,'#848881');
        }
      }
    }
    if(!indices.length)return;
    const g=new THREE.BufferGeometry();
    for(const [key,data,size] of [['position',positions,3],['uv',uv,2],['color',rgb,3]] as const)
      g.setAttribute(key,new THREE.Float32BufferAttribute(data,size));
    g.setIndex(indices);g.computeVertexNormals();
    const mesh=new THREE.Mesh(g,concrete);mesh.receiveShadow=true;mesh.name='Tidal bank';scene.add(mesh);
  }
  const sea=(i:number)=>!map.city.geography?.edges||map.city.geography.edges[i]==='ocean';
  if(sea(0))bank(true,lo,-1,lo,hiX);
  if(sea(2))bank(true,hiY,1,lo,hiX);
  for(const [y0,y1] of river?[[lo,river.y0],[river.y1,hiY]]:[[lo,hiY]]){
    if(sea(3))bank(false,lo,-1,y0,y1);
    if(sea(1))bank(false,hiX,1,y0,y1);
  }
  if(river){bank(true,river.y0,1,lo,hiX,true);bank(true,river.y1,-1,lo,hiX,true);}
  for(const d of [...map.docks,...map.decks]){
    const w=d.x1-d.x0,h=d.y1-d.y0,across=w>=h,n=Math.ceil(Math.max(w,h)/4);
    for(let i=0;i<=n;i++)for(const k of [.18,(across?h:w)-.18]){
      const t=.18+(Math.max(w,h)-.36)*i/n;
      const x=d.x0+(across?t:k),y=d.y0+(across?k:t);
      piles.add(x,base,y,.29,-base+.06,.29,'#514436');
      piles.add(x,-.86,y,.31,.28,.31,'#394039');
    }
  }
  for(const o of map.city.obstacles){
    if(o.kind!=='rock'||!o.obb)continue;
    const {cx,cy,hl,hw,ux,uy}=o.obb;
    const h=beachBed(map.city,cx,cy)??MEAN_SEA-.3;
    stones.add(cx,h-.36,cy,hl*2.22,o.h+.42,hw*2.22,o.color,Math.atan2(-uy,ux));
  }
  walls.build(scene);piles.build(scene);stones.build(scene);
}
