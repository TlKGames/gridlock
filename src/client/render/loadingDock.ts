import * as THREE from 'three';
import { BACK, LEVEL, LIP, HALF, SHOULDER, type LoadingDock } from '../../shared/world/launchSurfaces';
import { groundAt } from '../../shared/world/terrain';

// Concrete loading deck with a striped lip and sloping side aprons.
export function dockMesh(d: LoadingDock): THREE.Mesh {
  const points: number[] = [], colors: number[] = [];
  function strip(a: number, b: number, left: number, right: number, color: number, lift = .018) {
    const c = new THREE.Color(color);
    const vertex = (u: number, v: number) => {
      const x = d.x + (d.vertical ? -v : u), y = d.y + (d.vertical ? u : v);
      points.push(x, groundAt(x,y)+lift, y);
      colors.push(c.r,c.g,c.b);
    };
    vertex(a,left); vertex(a,right); vertex(b,right);
    vertex(a,left); vertex(b,right); vertex(b,left);
  }
  const cuts = [-BACK,-LEVEL,0,LIP];
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i-1], b = cuts[i];
    strip(a,b,-HALF,HALF,0x777d82);
    for (const s of [-1,1]) {
      // Triangulate the shoulder along the crease between the two grades.
      const start = i === 1 ? SHOULDER : HALF;
      strip(a,b,s*start,s*(start === HALF ? SHOULDER : HALF),0x51575b);
      strip(a,b,s*HALF-.25*(s+1)/2,s*HALF+.25*(1-s)/2,0xffb627,.033);
    }
  }
  for (let i = 0; i < 16; i++)
    strip(-.65,0,-HALF+i*.5,-HALF+(i+1)*.5,i%2 ? 0x292b30 : 0xffb627,.043);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g,new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}));
  mesh.receiveShadow = true;
  return mesh;
}
