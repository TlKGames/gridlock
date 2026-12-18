import { groundAt } from '../../shared/world/terrain';
// High-res municipal canvas textures & instanced decal plaques for Bayhaven park furniture:
// 1. Classic white-on-blue 3-arrow municipal RECYCLE plaque (mounted on park_rec & park_rec_sq).
// 2. Crisp PET WASTE STATION aluminum sign (mounted on top of pet_station).
import * as THREE from 'three';

function fallbackTex(): THREE.Texture {
  const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof HTMLCanvasElement === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  return ctx ? [c, ctx] : null;
}

function toTex(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Draws the classic 3-arrow chasing-triangle municipal recycling emblem centered at (cx, cy). */
function drawRecycleSymbol(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#f2f5f8';
  for (let k = 0; k < 3; k++) {
    ctx.save();
    ctx.rotate((k * Math.PI * 2) / 3);
    // Bold ribbon shaft along one edge of the triangle + folded tail + triangular arrowhead.
    ctx.beginPath();
    ctx.moveTo(-r * 0.42, -r * 0.78);
    ctx.lineTo(r * 0.34, -r * 0.78);
    ctx.lineTo(r * 0.34, -r * 0.96);
    ctx.lineTo(r * 0.68, -r * 0.63);
    ctx.lineTo(r * 0.34, -r * 0.30);
    ctx.lineTo(r * 0.34, -r * 0.48);
    ctx.lineTo(-r * 0.24, -r * 0.48);
    ctx.lineTo(-r * 0.48, -r * 0.12);
    ctx.lineTo(-r * 0.72, -r * 0.28);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

let recMat: THREE.MeshLambertMaterial | null = null;
let petMat: THREE.MeshLambertMaterial | null = null;
let dogMat: THREE.MeshLambertMaterial | null = null;

/** Classic white-on-municipal-blue 3-arrow RECYCLE plaque material. */
export function recyclePlaqueMaterial(): THREE.MeshLambertMaterial {
  if (recMat) return recMat;
  const pair = makeCanvas(256, 256);
  if (!pair) return (recMat = new THREE.MeshLambertMaterial({ map: fallbackTex() }));
  const [c, ctx] = pair;
  ctx.fillStyle = '#1b559c';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#eef4fa';
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, 232, 232);
  drawRecycleSymbol(ctx, 128, 108, 66);
  ctx.fillStyle = '#f2f5f8';
  ctx.font = '800 36px Bahnschrift, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('RECYCLE', 128, 214);
  return (recMat = new THREE.MeshLambertMaterial({ map: toTex(c) }));
}

/** Crisp municipal PET WASTE STATION sign material with dog-walker silhouette & reminder. */
export function petStationSignMaterial(): THREE.MeshLambertMaterial {
  if (petMat) return petMat;
  const pair = makeCanvas(256, 320);
  if (!pair) return (petMat = new THREE.MeshLambertMaterial({ map: fallbackTex() }));
  const [c, ctx] = pair;
  // Clean off-white enamel face + classic park-green border.
  ctx.fillStyle = '#eceee8';
  ctx.fillRect(0, 0, 256, 320);
  ctx.strokeStyle = '#195437';
  ctx.lineWidth = 12;
  ctx.strokeRect(10, 10, 236, 300);
  // Top park-green header bar.
  ctx.fillStyle = '#195437';
  ctx.fillRect(16, 16, 224, 62);
  ctx.fillStyle = '#f0f3ee';
  ctx.font = '800 30px Bahnschrift, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PET WASTE', 128, 42);
  ctx.font = '700 16px Bahnschrift, "Segoe UI", sans-serif';
  ctx.fillText('STATION', 128, 66);
  // Stylized dog-walker & leashed dog pictogram in park green.
  ctx.fillStyle = '#195437';
  ctx.strokeStyle = '#195437';
  // Person head & torso & legs.
  ctx.beginPath(); ctx.arc(76, 114, 11, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 11; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(76, 128); ctx.lineTo(74, 166); ctx.stroke();
  ctx.lineWidth = 8;
  ctx.beginPath(); ctx.moveTo(74, 166); ctx.lineTo(62, 200); ctx.moveTo(74, 166); ctx.lineTo(88, 200); ctx.stroke();
  // Arm + leash down to dog collar.
  ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(76, 136); ctx.lineTo(106, 152); ctx.stroke();
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(106, 152); ctx.lineTo(146, 174); ctx.stroke();
  // Dog body, head, tail & legs.
  ctx.fillRect(148, 176, 40, 16);
  ctx.beginPath(); ctx.arc(146, 174, 9, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(154, 190); ctx.lineTo(152, 204);
  ctx.moveTo(182, 190); ctx.lineTo(185, 204);
  ctx.moveTo(188, 178); ctx.lineTo(198, 168);
  ctx.stroke();
  // Bottom reminder banner.
  ctx.fillStyle = '#195437';
  ctx.fillRect(16, 224, 224, 78);
  ctx.fillStyle = '#f0f3ee';
  ctx.font = '800 20px Bahnschrift, "Segoe UI", sans-serif';
  ctx.fillText('PLEASE CLEAN UP', 128, 250);
  ctx.fillText('AFTER YOUR PET', 128, 278);
  return (petMat = new THREE.MeshLambertMaterial({ map: toTex(c) }));
}

/** Style 2/3 municipal DOG WASTE STATION sign (deep coastal-teal header + couple walking dog). */
export function dogStationSignMaterial(): THREE.MeshLambertMaterial {
  if (dogMat) return dogMat;
  const pair = makeCanvas(256, 320);
  if (!pair) return (dogMat = new THREE.MeshLambertMaterial({ map: fallbackTex() }));
  const [c, ctx] = pair;
  ctx.fillStyle = '#eff2ed';
  ctx.fillRect(0, 0, 256, 320);
  ctx.strokeStyle = '#154442';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 240, 304);
  ctx.fillStyle = '#154442';
  ctx.fillRect(12, 12, 232, 68);
  ctx.fillStyle = '#f2f5f2';
  ctx.font = '800 30px Bahnschrift, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('DOG WASTE', 128, 36);
  ctx.font = '800 24px Bahnschrift, "Segoe UI", sans-serif';
  ctx.fillText('STATION', 128, 64);
  // Couple walking a leashed dog pictogram.
  ctx.fillStyle = '#154442';
  ctx.strokeStyle = '#154442';
  // Person 1 (left) & Person 2 (center-left).
  for (const [px, r] of [[60, 10], [92, 9]] as const) {
    ctx.beginPath(); ctx.arc(px, 108, r, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 11; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(px, 122); ctx.lineTo(px, 162); ctx.stroke();
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(px, 162); ctx.lineTo(px - 8, 200); ctx.moveTo(px, 162); ctx.lineTo(px + 8, 200); ctx.stroke();
  }
  // Leash to dog on right.
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(100, 140); ctx.lineTo(148, 170); ctx.stroke();
  ctx.fillRect(150, 172, 46, 17);
  ctx.beginPath(); ctx.arc(148, 168, 10, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(156, 188); ctx.lineTo(154, 204);
  ctx.moveTo(188, 188); ctx.lineTo(191, 204);
  ctx.moveTo(196, 174); ctx.lineTo(208, 162);
  ctx.stroke();
  ctx.fillStyle = '#154442';
  ctx.fillRect(12, 224, 232, 82);
  ctx.fillStyle = '#f2f5f2';
  ctx.font = '800 22px Bahnschrift, "Segoe UI", sans-serif';
  ctx.fillText('PLEASE CLEAN UP', 128, 250);
  ctx.fillText('AFTER YOUR DOG', 128, 280);
  return (dogMat = new THREE.MeshLambertMaterial({ map: toTex(c) }));
}

export interface PlaqueSpot { x: number; y: number; angle: number; lx: number; lz: number; w: number; h: number }

/** Renders all decals of one material in a single InstancedMesh (1 draw call city-wide). */
export function buildParkPlaques(scene: THREE.Scene, spots: PlaqueSpot[], mat: THREE.MeshLambertMaterial, name: string): void {
  if (!spots.length) return;
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateY(Math.PI / 2);
  const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < spots.length; i++) {
    const sp = spots[i];
    const ca = Math.cos(sp.angle), sa = Math.sin(sp.angle);
    p.set(sp.x + sp.lx * ca, groundAt(sp.x,sp.y)+sp.lz, sp.y + sp.lx * sa);
    q.setFromAxisAngle(up, -sp.angle);
    s.set(1, sp.h, sp.w);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
  }
  mesh.name = name;
  mesh.computeBoundingSphere();
  scene.add(mesh);
}
