// Bayhaven Transit bus shelters & rural stop benches placed deterministically at real feederRoute stops:
// - Busy/urban stops get a full architectural steel-and-glass shelter with coastal-teal canopy branding,
//   separable tinted safety-glass panes (ready for Phase 1 Part 3 semi-breakable damage), slatted wooden
//   bench, overhead warm LED soffit light bar, and a double-sided backlit Bayhaven Transit route/ad cabinet.
// - Rural/remote stops get a clean coastal-teal-accented wooden stop bench beside the Bus Stop sign.
// Everything goes into TileBatches for automatic map-tile frustum & distance culling.
import { type Roofs } from './rainCover';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ZONES } from '../../shared/packs';
import { feederRoute } from '../../shared/world/busRoute';
import { CityMap } from '../../shared/world/city';
import type { City } from '../../shared/world/cityTypes';
import { groundAt } from '../../shared/world/terrain';
import { busShelterPanelTexture, busShelterRoofTexture } from './kioskArt';
import { tinted } from './roadSigns';
import type { BatchSlot, TileBatches } from './tileBatches';

const STEEL = '#2d343b';
const STEEL_TRIM = '#4a545d';
const FOOT = '#585f66';
const TEAL = '#1a6e70';
const TEAL_DARK = '#124e52';
const ROOF_TOP = '#cfd4d9';
const OFF_WHITE = '#e0dcd3';
const WOOD = '#8e623d';
const WOOD_DARK = '#6f4b2e';

const box = (w: number, h: number, d: number, x: number, y: number, z: number, col: string) =>
  tinted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), col);

interface ShelterKit {
  frame: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  roof: THREE.BufferGeometry;
  outerAd: THREE.BufferGeometry;
  innerAd: THREE.BufferGeometry;
  soffit: THREE.BufferGeometry;
  glassMat: THREE.MeshStandardMaterial;
  roofMat: THREE.MeshStandardMaterial;
  outerMat: THREE.MeshStandardMaterial;
  innerMat: THREE.MeshStandardMaterial;
  soffitMat: THREE.MeshBasicMaterial;
}

let shelterKitCache: ShelterKit | undefined;
let ruralBenchCache: THREE.BufferGeometry | undefined;

/** Slatted cedar-and-iron transit bench centered at (cx, 0, cz), facing +Z toward the curb. */
function benchParts(cx: number, cz: number, width: number, ruralCrest: boolean): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const half = width / 2;
  // 3 cast-iron leg frames (left, center divider, right) + concrete anchor pads.
  for (const lx of [-half + 0.14, 0, half - 0.14]) {
    out.push(
      box(0.11, 0.03, 0.52, cx + lx, 0.015, cz, FOOT),
      box(0.055, 0.44, 0.055, cx + lx, 0.23, cz + 0.19, STEEL),
      box(0.055, 0.88, 0.055, cx + lx, 0.45, cz - 0.20, STEEL),
      box(0.055, 0.055, 0.44, cx + lx, 0.43, cz, STEEL),
      // Armrest / anti-slouch center divider rail
      box(0.045, 0.04, 0.40, cx + lx, 0.64, cz + 0.01, STEEL_TRIM),
      box(0.045, 0.22, 0.045, cx + lx, 0.54, cz + 0.18, STEEL_TRIM),
    );
  }
  // 4 warm cedar seat slats + 3 backrest slats
  for (let i = 0; i < 4; i++) {
    out.push(box(width, 0.036, 0.095, cx, 0.47, cz - 0.14 + i * 0.11, i % 2 === 0 ? WOOD : WOOD_DARK));
  }
  for (let i = 0; i < 3; i++) {
    out.push(box(width, 0.085, 0.032, cx, 0.60 + i * 0.105, cz - 0.18, i === 1 ? WOOD_DARK : WOOD));
  }
  if (ruralCrest) {
    // Bayhaven Transit coastal-teal enameled crest bar crowning the rural bench.
    out.push(
      box(width + 0.06, 0.07, 0.045, cx, 0.92, cz - 0.19, TEAL),
      box(width + 0.02, 0.016, 0.05, cx, 0.92, cz - 0.19, OFF_WHITE),
    );
  }
  return out;
}

/** Builds cached architectural geometries & materials for Bayhaven Transit urban bus shelters. */
function shelterKit(): ShelterKit {
  if (shelterKitCache) return shelterKitCache;
  // Local frame: width along X [-1.72..+1.72], depth along Z [-0.68..+0.68], +Z faces the street/curb!
  const frameParts: THREE.BufferGeometry[] = [];
  // 4 main corner & rear-mid architectural steel posts + cast curb footpads.
  for (const [px, pz] of [[-1.64, -0.60], [-0.46, -0.60], [0.72, -0.60], [1.62, -0.60], [-1.64, 0.48], [1.62, 0.52]] as const) {
    frameParts.push(
      box(0.16, 0.04, 0.16, px, 0.02, pz, FOOT),
      box(0.085, 2.40, 0.085, px, 1.22, pz, STEEL),
    );
  }
  // Rear lower kick-rail & upper transom rail framing the 3 glass back panels.
  frameParts.push(
    box(3.34, 0.065, 0.065, -0.01, 0.18, -0.60, STEEL),
    box(3.34, 0.08, 0.08, -0.01, 2.34, -0.60, STEEL),
    // Left windbreak side top & bottom glass rails
    box(0.065, 0.065, 1.08, -1.64, 0.18, -0.06, STEEL),
    box(0.08, 0.08, 1.12, -1.64, 2.34, -0.06, STEEL),
    // Overhead steel roof purlins & front gutter beam
    box(3.34, 0.09, 0.09, -0.01, 2.40, 0.52, STEEL),
    box(0.08, 0.08, 1.24, -0.46, 2.38, -0.04, STEEL_TRIM),
    box(0.08, 0.08, 1.24, 0.72, 2.38, -0.04, STEEL_TRIM),
  );
  // Gently pitched overhanging canopy roof with coastal-teal Bayhaven Transit wrap-around fascia!
  const tilt = -0.06; // slightly higher toward the +Z curb for rain drainage off the rear
  const roofBox = (w: number, h: number, d: number, x: number, y: number, z: number, col: string) =>
    tinted(new THREE.BoxGeometry(w, h, d).translate(x, y, z).rotateX(tilt).translate(0, 2.48, -0.02), col);
  frameParts.push(
    roofBox(3.74, 0.07, 1.66, 0, 0.05, 0, ROOF_TOP),
    // Wrap-around coastal-teal fascia skirt + crisp white lower pinstripe
    roofBox(3.78, 0.15, 0.06, 0, 0.0, 0.82, TEAL),
    roofBox(3.78, 0.15, 0.06, 0, 0.0, -0.82, TEAL),
    roofBox(0.06, 0.15, 1.68, -1.87, 0.0, 0, TEAL),
    roofBox(0.06, 0.15, 1.68, 1.87, 0.0, 0, TEAL),
    roofBox(3.80, 0.024, 0.068, 0, -0.055, 0.82, OFF_WHITE),
    roofBox(0.068, 0.024, 1.70, 1.87, -0.055, 0, OFF_WHITE),
    // Dark teal soffit ceiling trim recess
    roofBox(3.52, 0.03, 1.44, 0, -0.02, 0, TEAL_DARK),
  );
  // Right-end illuminated Bayhaven Transit ad & route-map cabinet (x = +1.54, faces approaching traffic!)
  frameParts.push(
    box(0.16, 2.16, 1.12, 1.54, 1.26, -0.04, STEEL),
    box(0.18, 0.09, 1.16, 1.54, 0.22, -0.04, TEAL),
    box(0.18, 0.09, 1.16, 1.54, 2.30, -0.04, TEAL),
  );
  // Built-in 1.92 m cedar passenger bench along the rear glass wall (shifted left clear of the ad cabinet).
  frameParts.push(...benchParts(-0.34, -0.26, 1.92, false));
  // Etched coastal-teal safety stripes across the glass height (part of frame/trim for crisp visibility).
  frameParts.push(
    box(3.22, 0.05, 0.03, -0.02, 1.18, -0.60, TEAL),
    box(0.03, 0.05, 1.04, -1.64, 1.18, -0.06, TEAL),
  );

  // Separable tinted safety-glass panes (3 rear bays + 1 left windbreak bay) for Part 3 shattering!
  const glass = mergeGeometries([
    new THREE.BoxGeometry(1.08, 2.08, 0.022).translate(-1.05, 1.26, -0.60),
    new THREE.BoxGeometry(1.08, 2.08, 0.022).translate(0.13, 1.26, -0.60),
    new THREE.BoxGeometry(0.80, 2.08, 0.022).translate(1.17, 1.26, -0.60),
    new THREE.BoxGeometry(0.022, 2.08, 0.98).translate(-1.64, 1.26, -0.06),
  ])!;
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#7db8c6', transparent: true, opacity: 0.34, roughness: 0.14, metalness: 0.22, depthWrite: false,
  });

  // Top-down coastal-teal roof branding panel flush atop the pitched canopy.
  const roof = new THREE.PlaneGeometry(3.66, 1.58).rotateX(-Math.PI / 2).translate(0, 0.09, 0).rotateX(tilt).translate(0, 2.48, -0.02);
  const roofMat = new THREE.MeshStandardMaterial({ map: busShelterRoofTexture(), roughness: 0.55, metalness: 0.1 });

  // Double-sided backlit Bayhaven Transit route map & timetable lightbox faces.
  const outerAd = new THREE.PlaneGeometry(1.00, 1.92).rotateY(Math.PI / 2).translate(1.628, 1.26, -0.04);
  const innerAd = new THREE.PlaneGeometry(1.00, 1.92).rotateY(-Math.PI / 2).translate(1.452, 1.26, -0.04);
  const outerTex = busShelterPanelTexture('outer');
  const innerTex = busShelterPanelTexture('inner');
  const outerMat = new THREE.MeshStandardMaterial({ map: outerTex, emissive: '#ffffff', emissiveMap: outerTex, emissiveIntensity: 0.35, roughness: 0.35 });
  const innerMat = new THREE.MeshStandardMaterial({ map: innerTex, emissive: '#ffffff', emissiveMap: innerTex, emissiveIntensity: 0.35, roughness: 0.35 });

  // Overhead warm-white LED soffit light bar tucked inside the canopy ceiling.
  const soffit = new THREE.BoxGeometry(2.36, 0.03, 0.14).translate(-0.24, -0.035, 0.02).rotateX(tilt).translate(0, 2.48, -0.02);
  const soffitMat = new THREE.MeshBasicMaterial({ color: '#f4e9cf' });

  shelterKitCache = {
    frame: mergeGeometries(frameParts)!,
    glass, roof, outerAd, innerAd, soffit,
    glassMat, roofMat, outerMat, innerMat, soffitMat,
  };
  return shelterKitCache;
}

/** Standalone rural/remote Bayhaven Transit bus stop bench geometry (cached). */
function ruralBenchGeo(): THREE.BufferGeometry {
  if (ruralBenchCache) return ruralBenchCache;
  return (ruralBenchCache = mergeGeometries(benchParts(0, 0, 1.96, true))!);
}

/** Places Bayhaven Transit bus shelters (busy stops) & rural benches (remote stops) at all real bus stops. */
export function addBusShelters(batches: TileBatches, city: City, map: CityMap, roofs?: Roofs): void {
  const stops = feederRoute(city)?.stops ?? [];
  if (!stops.length) return;
  const kit = shelterKit();
  const bench = ruralBenchGeo();
  const simpleShelter = mergeGeometries([
    box(3.6, 0.18, 1.55, 0, 2.48, 0, TEAL),
    box(0.12, 2.4, 0.12, -1.64, 1.2, -0.59, STEEL),
    box(0.12, 2.4, 0.12, 1.64, 1.2, -0.59, STEEL),
    box(0.14, 2.22, 1.07, 1.64, 1.18, -0.04, STEEL_TRIM),
    box(2.2, 0.12, 0.46, -0.22, 0.46, -0.25, WOOD),
  ])!;
  const simpleBench = mergeGeometries([
    box(1.9, 0.12, 0.46, 0, 0.46, 0, WOOD),
    box(1.9, 0.4, 0.06, 0, 0.73, -0.18, WOOD),
    ...[-0.72, 0.72].map(x => box(0.08, 0.44, 0.4, x, 0.22, 0, STEEL)),
  ])!;
  const placed: { x: number; y: number; angle: number; slots: BatchSlot[] }[] = [];

  for (const st of stops) {
    const side = st.y > st.lane.y ? 1 : -1;
    const angle = side > 0 ? Math.PI : 0; // local +Z faces straight toward the road & approaching bus
    const zone = ZONES[map.zoneAt(st.x, st.y)];
    if (zone?.busy) {
      // Full coastal-teal shelter seated back from the curb boarding apron, clear of the Bus Stop sign at st.x + 1.
      const x = st.x - 1.50, y = st.y + side * 0.72;
      const center = y + side * .02, slope = -side * Math.tan(.06);
      roofs?.add({ x0: x - 1.87, x1: x + 1.87, y0: center - .83, y1: center + .83 },
        groundAt(x, y) + 2.57 - .83 * slope, 0, slope);
      placed.push({
        x, y, angle,
        slots: [
          batches.add(x, y, 'solid', kit.frame),
          batches.add(x, y, 'solid', kit.glass, kit.glassMat),
          batches.add(x, y, 'solid', kit.roof, kit.roofMat),
          batches.add(x, y, 'solid', kit.outerAd, kit.outerMat),
          batches.add(x, y, 'solid', kit.innerAd, kit.innerMat),
          batches.add(x, y, 'solid', kit.soffit, kit.soffitMat),
        ],
      });
    } else {
      // Rural/remote stop: clean wooden transit bench beside the Bus Stop sign.
      const x = st.x - 1.05, y = st.y + side * 0.64;
      placed.push({ x, y, angle, slots: [batches.add(x, y, 'solid', bench)] });
    }
  }

  for (const { x, y, slots } of placed) {
    const far = batches.add(x, y, 'solid', slots.length === 1 ? simpleBench : simpleShelter);
    batches.lod(x, y, slots, [far]);
    slots.push(far);
  }
  batches.afterBuild(() => {
    const pose = new THREE.Object3D();
    for (const p of placed) {
      pose.position.set(p.x, groundAt(p.x, p.y), p.y);
      pose.rotation.set(0, p.angle, 0);
      pose.updateMatrix();
      for (const s of p.slots) s.setMatrix(pose.matrix);
    }
  });
}
