import * as THREE from 'three';
import { DECK, EDGE, RUN, type PracticeRamp } from '../../shared/world/practiceRamp';
import { groundAt } from '../../shared/world/terrain';

// Two approaches, contrasting shoulders, edge stripes and arrows pointing uphill.
// All heights come from the same installed circuit profile as the wheel samples.
export function practiceRamp(r: PracticeRamp): THREE.Mesh {
  const points: number[] = [], colors: number[] = [];
  type Point = [number, number];
  function face(hex: number, vertices: Point[], lift = .02) {
    const color = new THREE.Color(hex);
    for (let i = 2; i < vertices.length; i++) {
      const a = vertices[0], b = vertices[i - 1], c = vertices[i];
      const up = (b[0]-a[0]) * (c[1]-a[1]) < (b[1]-a[1]) * (c[0]-a[0]);
      for (const [u, v] of up ? [a,b,c] : [a,c,b]) {
        const x = r.x + u, y = r.y + v;
        points.push(x, groundAt(x, y) + lift, y);
        colors.push(color.r, color.g, color.b);
      }
    }
  }
  for (const s of [-1, 1]) {
    const end = s * RUN;
    face(0x38424b, [[0,-DECK],[0,DECK],[end,EDGE],[end,-EDGE]]);
    face(0xcb5420, [[0,s*DECK],[-RUN,s*EDGE],[RUN,s*EDGE]]);
    for (const t of [-1, 1]) {
      const edge = t * DECK;
      face(0xffb526, [[0,edge],[0,edge-t*.38],[end,edge-t*.38],[end,edge]], .035);
      for (const d of [1,4,7]) {
        face(0xffefc7, [[s*d,0],[s*(d+.8),0],[s*(d+2.2),t*3],[s*(d+1.4),t*3]], .035);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.receiveShadow = true;
  return mesh;
}

// Keep the contact cue on the surface even with the sun's shadow map disabled.
export class JumpShadow extends THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  constructor() {
    super(new THREE.PlaneGeometry(1, 1, 8, 4), new THREE.MeshBasicMaterial({
      color: 0x10141b, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
  }
  place(x: number, y: number, a: number, length: number, width: number, clearance: number) {
    const pos = this.geometry.getAttribute('position'), uv = this.geometry.getAttribute('uv');
    const c = Math.cos(a), s = Math.sin(a);
    this.position.set(x, groundAt(x, y), y);
    for (let i = 0; i < pos.count; i++) {
      const u = (uv.getX(i) - .5) * length, v = (uv.getY(i) - .5) * width;
      const dx = c*u - s*v, dy = s*u + c*v;
      pos.setXYZ(i, dx, groundAt(x+dx, y+dy) - this.position.y + .05, dy);
    }
    pos.needsUpdate = true;
    this.geometry.computeBoundingSphere();
    this.material.opacity = .32 / (1 + clearance * .32);
  }
  release() {
    this.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
