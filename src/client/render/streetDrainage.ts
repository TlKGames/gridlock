import * as THREE from 'three';
import type {CityMap} from '../../shared/world/city';
import {streetGrades,TOE,CAP,GUTTER,LANDING,RUN,STEP} from '../../shared/world/streetGrades';
import {KERB_H} from '../../shared/world/pavement';

// Face the graded terrain itself, keeping the cap below the property boundary.
// One local mesh per junction. No extra object per stone or drain slot.
export function streetDrainage(scene:THREE.Scene,map:CityMap){
  const grades=streetGrades(map);
  const mat=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  for(const s of grades.sites){
    const positions:number[]=[],colors:number[]=[];
    for(const vertical of [false,true])for(const side of [-1,1])for(const dir of [-1,1]){
      const point=(d:number,w:number)=>{
        const a=dir*d,b=side*((vertical?s.halfX:s.halfY)+w);
        const x=s.x+(vertical?b:a),y=s.y+(vertical?a:b);
        const p=grades.district?.transform(x,y);
        return [p?.x??x,grades.survey(x,y)-(w<0?KERB_H:0),p?.y??y];
      };
      const strip=(start:number,end:number,w0:number,w1:number,color:string,offset:number)=>{
        const c=new THREE.Color(color);
        const corners=[point(start,w0),point(start,w1),point(end,w1),point(end,w0)];
        for(const i of [0,1,2,0,2,3]){
          const [x,z,y]=corners[i];
          positions.push(x,z+offset,y);colors.push(c.r,c.g,c.b);
        }
      };
      for(let d=LANDING;d<RUN;d+=STEP){
        const end=d+STEP;
        // A darker invert in the channel and spaced metal grates.
        strip(d,end,-GUTTER*2,-GUTTER,'#746f65',.006);
        strip(d,end,-GUTTER,-.005,'#625e55',.006);
        if(d===18||d===34)for(let i=0;i<8;i++)
          strip(d+i*.1,d+i*.1+.055,-.66,-.06,'#373c3b',.015);
        const low=point(end,TOE),high=point(end,CAP);
        if(Math.abs(high[1]-low[1])<.12)continue;
        strip(d,end,TOE,CAP,d%4?'#857d70':'#958e81',.015);
        strip(d,end,CAP,3,'#b9b09e',.018);
      }
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geo.computeVertexNormals();
    const mesh=new THREE.Mesh(geo,mat);mesh.name='Retaining walls and drainage';mesh.receiveShadow=true;
    scene.add(mesh);
  }
}
