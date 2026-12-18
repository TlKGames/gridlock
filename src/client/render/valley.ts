import { withSnow } from './seasonLook';
import { STREET,WHITE,YELLOW } from './roadPaint';
import { KERB_H,ABUTMENT } from '../../shared/world/roadSurface';
import * as THREE from 'three';
import { LANE_W } from '../../shared/world/cityTypes';
import type { CityMap } from '../../shared/world/city';
import { course,offset,bed,deckHeight,railRange,valleyBridges,type Point } from '../../shared/world/watershed';
import { streetGrades } from '../../shared/world/streetGrades';
import type { BridgeFade } from './bridgeFade';

// Each ribbon is a single indexed draw, including its painted lines.
class Ribbon {
  xyz:number[]=[];
  colors:number[]=[];
  faces:number[]=[];
  vertex(p:Point,h:number,color:THREE.Color){
    this.xyz.push(p.x,h,p.y);
    this.colors.push(color.r,color.g,color.b);
  }
  row(n:number){
    const start=this.xyz.length/3-n*2;
    for(let i=start;i<start+n-1;i++)this.faces.push(i,i+1,i+n,i+n,i+1,i+n+1);
  }
  geometry(){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.xyz,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.colors,3));
    g.setIndex(this.faces);
    g.computeVertexNormals();
    return g;
  }
  add(scene:THREE.Scene,fade?:BridgeFade){
    if(!this.faces.length)return;
    const m=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
    const mesh=new THREE.Mesh(this.geometry(),fade?fade.material(withSnow(m)):m);
    mesh.receiveShadow=true;
    scene.add(mesh);
  }
}

export function drawValley(scene:THREE.Scene,map:CityMap,fade:BridgeFade){
  const city=map.city,grades=streetGrades(map);
  const banks=new Ribbon(),water=new Ribbon(),flow:number[]=[];
  const layers=[-10,-6,-4,-2,0,3,8,15,24];
  const palette=[0x829360,0x697f46,0x878042,0xb39b69,0xcbb483,0xa49974,0x757665,0x535947,0x394644].map(n=>new THREE.Color(n));
  const tint=new THREE.Color();
  for(const [i,p] of course(city).entries()){
    for(const side of [-1,1])for(let j=0;j<layers.length;j++){
      const k=side<0?j:layers.length-1-j,d=Math.min(p.radius-.1,layers[k]);
      const q=offset(p,side*(p.radius-d));
      tint.copy(palette[k]).multiplyScalar(1+.084*Math.sin(i*.41+k)+.058*Math.cos(i*.13+side));
      banks.vertex(q,bed(d)+(d< -5?.013:0),tint);
    }
    if(i)banks.row(layers.length*2);
    for(let j=-12;j<=12;j++){
      const u=(p.radius+4)*j/12;
      water.vertex(offset(p,u),0,tint);
      flow.push(p.radius-Math.abs(u),p.ny,-p.nx);
    }
    if(i)water.row(25);
  }
  banks.add(scene);
  // Only the elevated span needs a separate mesh. Both landings meet
  // the same recessed, textured street surface as every other approach.
  const bridges=new Ribbon();
  const asphalt=new THREE.Color(STREET),walk=new THREE.Color(0xaaa598);
  const white=new THREE.Color(WHITE),yellow=new THREE.Color(YELLOW);
  for(const s of valleyBridges(city)){
    const x=s.ux!,y=s.uy!,h=s.width/2,len=Math.hypot(s.x1-s.x0,s.y1-s.y0);
    // Keep the flat approaches clear of the original grid paint on legacy maps.
    const lift=s===city.northDeck ? .012 : 0;
    const mesh=bridges;
    const at=(t:number,u:number)=>({x:s.x0+x*t-y*u,y:s.y0+y*t+x*u});
    function strip(a:number,b:number,u:number,v:number,z:number,color:THREE.Color,top=z){
      if(b<=a)return;
      const n=Math.ceil((b-a)/3);
      for(let i=0;i<=n;i++){
        const t=a+(b-a)*i/n,p=at(t,u),q=at(t,v),height=deckHeight(s,t)+lift;
        mesh.vertex(p,grades.surface(p.x,p.y)+height+z,color);
        mesh.vertex(q,grades.surface(q.x,q.y)+height+top,color);
        if(i)mesh.row(2);
      }
    }
    const a=ABUTMENT,b=len-a;
    strip(a,b,-h,h,0,asphalt);
    strip(a,b,h+2,-h-2,-.53,walk);
    for(const sign of [-1,1]){
      const edge=sign*(h-.4),middle=sign*.2;
      strip(a,b,edge-.08,edge+.08,.009,white);
      strip(a,b,middle-.075,middle+.075,.009,yellow);
      if(s.lanes===2)strip(a,b,sign*LANE_W-.075,sign*LANE_W+.075,.009,white);
      const curb=sign*h,outer=sign*(h+2);
      strip(a,b,curb,curb,0,walk,KERB_H);
      strip(a,b,Math.min(curb,outer),Math.max(curb,outer),KERB_H,walk);
      const {start,end}=railRange(city,s,sign);
      strip(start,end,outer,outer,-.53,walk,.79);
      strip(start,end,outer-sign*.3,outer-sign*.3,KERB_H,walk,.79);
      strip(start,end,outer-sign*.3,outer,.79,white);
    }
  }
  bridges.add(scene,fade);
  const g=water.geometry();
  g.setAttribute('banks',new THREE.Float32BufferAttribute(flow,3));
  return g;
}
