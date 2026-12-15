// At street-view distances a tire and its hub occupy only a few pixels. Join their silhouettes
// to the body so the color and shadow passes can each draw the car and wheels together.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

interface Wheel { x: number; y: number; side: number; inner: number; outer: number; radiusSq: number }
export interface TrafficBodies { near: THREE.BufferGeometry; far: THREE.BufferGeometry }

function wheelOutlines(geometry: THREE.BufferGeometry): Wheel[] {
  const hub = geometry.getAttribute('hub'), pos = geometry.getAttribute('position');
  const wheels: Wheel[] = [];
  for (let i = 0; i < pos.count; i++) {
    const x = hub.getX(i), y = hub.getY(i), z = pos.getZ(i), side = Math.sign(z);
    let wheel = wheels.find(w => w.x === x && w.y === y && w.side === side);
    if (!wheel) {
      wheel = { x, y, side, inner: Infinity, outer: 0, radiusSq: 0 };
      wheels.push(wheel);
    }
    wheel.inner = Math.min(wheel.inner, Math.abs(z));
    wheel.outer = Math.max(wheel.outer, Math.abs(z));
    wheel.radiusSq = Math.max(wheel.radiusSq, (pos.getX(i) - x) ** 2 + (pos.getY(i) - y) ** 2);
  }
  return wheels;
}

const tire = new THREE.Color('#202020'), rim = new THREE.Color('#85898b');
function simpleWheels(wheels: Wheel[]): THREE.BufferGeometry {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  for (const wheel of wheels) {
    const radius = Math.sqrt(wheel.radiusSq), base = positions.length / 3;
    // Tread spans the tire width. Duplicate the outer hub ring to keep its edge sharp.
    for (const [r, z, color] of [
      [radius, wheel.inner, tire], [radius, wheel.outer, tire], [radius * 0.55, wheel.outer, tire],
      [radius * 0.55, wheel.outer, rim],
    ] as const) {
      for (let i = 0; i < 8; i++) {
        const a = wheel.side * i * Math.PI / 4;
        positions.push(wheel.x + r * Math.cos(a), wheel.y + r * Math.sin(a), wheel.side * z);
        colors.push(color.r, color.g, color.b);
      }
    }
    for (let i = 0; i < 8; i++) {
      const a = base + i, b = base + (i + 1) % 8;
      indices.push(a, b, b + 8, a, b + 8, a + 8, a + 8, b + 8, b + 16, a + 8, b + 16, a + 16);
    }
    for (let i = 1; i < 7; i++) {
      indices.push(base, base + i + 1, base + i, base + 24, base + 24 + i, base + 25 + i);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setIndex(indices);
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

/** Both stock body views reference the same GPU buffers. Only the index/vertex draw count changes. */
export function trafficBodies(body: THREE.BufferGeometry, wheels: THREE.BufferGeometry): TrafficBodies {
  const wheelGeo = simpleWheels(wheelOutlines(wheels)), shell = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) shell.setAttribute(name, body.getAttribute(name));
  shell.setIndex(body.index);
  const far = mergeGeometries([shell, body.index ? wheelGeo : wheelGeo.toNonIndexed()])!;
  return trafficViews(body, far);
}

export function trafficViews(body: THREE.BufferGeometry, far: THREE.BufferGeometry): TrafficBodies {
  const near = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(far.attributes)) near.setAttribute(name, attr);
  near.setIndex(far.index);
  near.setDrawRange(0, body.index?.count ?? body.attributes.position.count);
  return { near, far };
}

export interface TrafficDetail {
  bodies: TrafficBodies;
  wheels: THREE.Mesh;
}

/** Hysteresis across the boundary, using the active lens during zooms and camera transitions. */
export function showTrafficWheels(body: THREE.Mesh, detail: TrafficDetail, position: THREE.Vector3,
  camera: THREE.Camera | null, keepDetail: boolean): void {
  const zoom = camera instanceof THREE.PerspectiveCamera ? camera.zoom : 1;
  const reach = (detail.wheels.visible ? 110 : 95) * zoom;
  const far = !keepDetail && !!camera && camera.position.distanceToSquared(position) > reach * reach;
  body.geometry = far ? detail.bodies.far : detail.bodies.near;
  detail.wheels.visible = !far;
}
