// The dartboard and the darts in 3D, for the board on the table screen (dartsScene.ts). The board: its face (dartsBoard.ts's drawing, with the sisal's
// bristle grain over it), the steel wire spider standing proud of it. A dart:
// steel point, ringed tungsten barrel, shaft and four flights, in a group that spins about its length.
// Meters, the board's face at z = 0 round the origin, a dart's point at its origin, the rest along +z.
import * as THREE from 'three';
import { BOARD, BULL, DOUBLE, OUTER_BULL, TREBLE } from '../../shared/games/darts';
import { drawFace } from './dartsBoard';

const mm = (v: number) => v / 1000;

/** The face: the segments and numbers, then the bristles' grain (end-on sisal: a fine speckle). */
function faceTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.setTransform(512 / BOARD, 0, 0, 512 / BOARD, 512, 512);
  drawFace(g);
  g.setTransform(1, 0, 0, 1, 0, 0);
  const img = g.getImageData(0, 0, 1024, 1024), d = img.data, edge = (512 * DOUBLE[1]) / BOARD;
  for (let y = 0; y < 1024; y++) for (let x = 0; x < 1024; x++) {
    if (Math.hypot(x - 512, y - 512) > edge) continue;
    const i = (y * 1024 + x) * 4, n = (Math.random() - 0.5) * 34 * (0.6 + 0.4 * Math.random());
    d[i] = Math.max(0, d[i] + n); d[i + 1] = Math.max(0, d[i + 1] + n * 0.9); d[i + 2] = Math.max(0, d[i + 2] + n * 0.75);
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

let face: THREE.CanvasTexture | null = null;

/** The board: body, face, the spider's rings and radial wires. */
export function buildBoard(): THREE.Group {
  const g = new THREE.Group(), R = mm(BOARD);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.038, 96), new THREE.MeshStandardMaterial({ color: '#151515', roughness: 0.9 }));
  // Its thickness throws a slight shadow on the cabinet: a little depth.
  body.rotation.x = Math.PI / 2; body.position.z = -0.019; body.receiveShadow = body.castShadow = true;
  const front = new THREE.Mesh(new THREE.CircleGeometry(R, 128), new THREE.MeshStandardMaterial({ map: (face ??= faceTexture()), roughness: 0.95 }));
  front.position.z = 0.0004; front.receiveShadow = true;
  g.add(body, front);
  // The spider: round wires at each ring, straight ones between the segments.
  const wire = new THREE.MeshStandardMaterial({ color: '#c9ccd0', metalness: 0.9, roughness: 0.28 });
  for (const r of [BULL, OUTER_BULL, TREBLE[0], TREBLE[1], DOUBLE[0], DOUBLE[1]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(mm(r), 0.0006, 6, 160), wire);
    ring.position.z = 0.0008; ring.castShadow = true; g.add(ring);
  }
  const len = mm(DOUBLE[1] - OUTER_BULL);
  for (let k = 0; k < 20; k++) {
    const a = ((k - 0.5) * Math.PI) / 10, r = mm((DOUBLE[1] + OUTER_BULL) / 2);
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.0011, len, 0.0011), wire);
    w.position.set(r * Math.sin(a), r * Math.cos(a), 0.0008); w.rotation.z = -a; w.castShadow = true;
    g.add(w);
  }
  return g;
}

/** The flights' print: a player's color with a bold stripe. */
function flightTexture(colour: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = colour; g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillRect(0, 24, 64, 7);
  g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, 31, 64, 3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A steel-tip dart in `colour`'s flights: the group's child `spin` turns about the dart's length. */
export function buildDart(colour: string): THREE.Group {
  const g = new THREE.Group(), spin = new THREE.Group();
  spin.name = 'spin';
  g.add(spin);
  const along = (geo: THREE.BufferGeometry, z0: number, z1: number, mat: THREE.Material) => {
    geo.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(geo, mat); m.position.z = (z0 + z1) / 2; m.castShadow = true; spin.add(m); return m;
  };
  const steel = new THREE.MeshStandardMaterial({ color: '#c8ccd1', metalness: 0.9, roughness: 0.22 });
  const tungsten = new THREE.MeshStandardMaterial({ color: '#7d838b', metalness: 0.85, roughness: 0.3 });
  const grip = new THREE.MeshStandardMaterial({ color: '#4c5259', metalness: 0.8, roughness: 0.55 });
  along(new THREE.CylinderGeometry(0.0012, 0.0003, 0.032, 10), 0, 0.032, steel);
  // The barrel: smooth front and back, ringed grip in the middle.
  along(new THREE.CylinderGeometry(0.0033, 0.0022, 0.008, 20), 0.032, 0.04, tungsten);
  for (let k = 0; k < 9; k++) along(new THREE.CylinderGeometry(k % 2 ? 0.0036 : 0.0033, k % 2 ? 0.0036 : 0.0033, 0.003, 20), 0.04 + k * 0.003, 0.043 + k * 0.003, k % 2 ? tungsten : grip);
  along(new THREE.CylinderGeometry(0.0025, 0.0034, 0.012, 20), 0.067, 0.079, tungsten);
  along(new THREE.CylinderGeometry(0.0021, 0.0023, 0.038, 12), 0.079, 0.117, new THREE.MeshStandardMaterial({ color: '#1b1b1d', metalness: 0.4, roughness: 0.35 }));
  // Four flights round the back of the shaft (the shape's y runs back along the dart, its x out).
  const shape = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.015, 0.014), new THREE.Vector2(0.0165, 0.04), new THREE.Vector2(0, 0.044)]);
  const geo = new THREE.ShapeGeometry(shape);
  geo.scale(1, 1, 1);
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 0.0165, pos.getY(i) / 0.044);
  const flightMat = new THREE.MeshStandardMaterial({ map: flightTexture(colour), roughness: 0.55, side: THREE.DoubleSide });
  for (let k = 0; k < 4; k++) {
    const f = new THREE.Mesh(geo, flightMat);
    f.rotation.set(Math.PI / 2, 0, 0); f.position.set(0.0015, 0, 0.078); f.castShadow = true;
    const holder = new THREE.Group();
    holder.add(f); holder.rotation.z = (k * Math.PI) / 2;
    spin.add(holder);
  }
  return g;
}

/** A dart's spin group. */
export const spinOf = (dart: THREE.Group) => dart.getObjectByName('spin')!;
