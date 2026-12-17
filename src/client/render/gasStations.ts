// Gas stations (layout: shared/world/gas.ts): QuikTrip-inspired dark basalt & forge-crimson
// forecourt canopy with bright LED soffit ceiling & perimeter lightboxes, branded multi-grade fuel
// dispensers with safety bollards, illuminated corner price pylon, and the subtle Barad-dûr
// twin-spire entrance storefront (gasStorefront.ts).
import { rainIndex } from './rainCover';
import * as THREE from 'three';
import { SERVICES } from '../../shared/packs';
import type { City } from '../../shared/world/cityTypes';
import { gasLayout } from '../../shared/world/gas';
import { groundAt } from '../../shared/world/terrain';
import { markBuilding } from './buildingPicking';
import { onEyeLevel } from './eyeLevel';
import {
  gasCanopyFasciaTexture, gasCanopyTopTexture, gasPumpFaceTexture,
  gasPylonTopTexture, gasPylonVerticalTexture,
} from './gasStationArt';
import { addGasStorefront, makeStorefrontMats, type StorefrontMats } from './gasStorefront';
import type { ParticleLayer } from './particles';

const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const upright = new THREE.PlaneGeometry(1, 1);
const CANOPY_H = 5.0, CANOPY_T = 0.66;

export class GasStations {
  private glows: { x: number; y: number; size: number }[] = [];
  private pylonMat: THREE.MeshStandardMaterial;
  private fasciaMat: THREE.MeshStandardMaterial;
  private ledRed: THREE.MeshStandardMaterial;
  private ledWhite: THREE.MeshStandardMaterial;
  private pumpMats: THREE.MeshStandardMaterial[];
  private storeMats: StorefrontMats;
  private topCaps: THREE.Object3D[] = [];

  constructor(scene: THREE.Scene, city: City) {
    const roofs = rainIndex(scene).replace('gas');
    const basalt = new THREE.MeshLambertMaterial({ color: '#272b31' });
    const slate = new THREE.MeshLambertMaterial({ color: '#393f47' });
    const trim = new THREE.MeshLambertMaterial({ color: '#58606a' });
    const ivory = new THREE.MeshLambertMaterial({ color: '#d4cec2' });
    const red = new THREE.MeshLambertMaterial({ color: '#be3024' });
    const gold = new THREE.MeshLambertMaterial({ color: '#d89b28' });
    const bollardYellow = new THREE.MeshLambertMaterial({ color: '#d4a124' });
    const concrete = new THREE.MeshLambertMaterial({ color: '#a5a39c' });
    const dark = new THREE.MeshLambertMaterial({ color: '#1f2226' });
    const canopyTop = new THREE.MeshBasicMaterial({ map: gasCanopyTopTexture() });
    const signTop = new THREE.MeshBasicMaterial({ map: gasPylonTopTexture() });

    const litMat = (map: THREE.CanvasTexture, base = 0.14) => new THREE.MeshStandardMaterial({
      map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: base, roughness: 0.42, metalness: 0.06, envMapIntensity: 0.35,
    });
    this.pylonMat = litMat(gasPylonVerticalTexture(), 0.14);
    this.fasciaMat = litMat(gasCanopyFasciaTexture(), 0.16);
    this.pumpMats = [1, 2, 3, 4].map((n) => litMat(gasPumpFaceTexture(n), 0.14));
    this.ledRed = new THREE.MeshStandardMaterial({ color: '#cf2d20', emissive: '#ff3b22', emissiveIntensity: 0.25, roughness: 0.35 });
    this.ledWhite = new THREE.MeshStandardMaterial({ color: '#ece6d8', emissive: '#fff2d8', emissiveIntensity: 0.4, roughness: 0.25 });
    this.storeMats = makeStorefrontMats();

    for (const s of city.services) {
      if (SERVICES[s.spec].verb !== 'gas') continue;
      const lot = city.lots[s.lot];
      if (!lot?.building) continue;
      const group = new THREE.Group();
      const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        m.scale.set(sx, sy, sz);
        m.rotation.y = ry;
        m.castShadow = geo === box;
        m.receiveShadow = geo === box;
        m.updateMatrix();
        m.matrixAutoUpdate = false;
        group.add(m);
      };

      const L = gasLayout(lot);
      const c = L.canopy, cx = (c.x0 + c.x1) / 2, cy = (c.y0 + c.y1) / 2, cw = c.x1 - c.x0, cd = c.y1 - c.y0;
      const g0 = groundAt(cx, cy);
      roofs.add(c, g0 + CANOPY_H + CANOPY_T + .025);
      const quarter = L.along ? 0 : (L.dir[0] > 0 ? Math.PI / 2 : -Math.PI / 2);

      // 1. Forecourt canopy: bright warm-ivory soffit underside + recessed LED light panels + dark basalt fascia + glowing crimson LED rim.
      add(box, ivory, cx, g0 + CANOPY_H, cy, cw - 0.18, 0.08, cd - 0.18);
      add(box, slate, cx, g0 + CANOPY_H + 0.08, cy, cw, CANOPY_T - 0.16, cd);
      add(box, trim, cx, g0 + CANOPY_H + CANOPY_T - 0.08, cy, cw + 0.14, 0.1, cd + 0.14);
      add(box, basalt, cx, g0 + CANOPY_H + 0.04, cy, cw + 0.08, 0.1, cd + 0.08);
      // Glowing crimson accent band wrapping all four lower edges of the canopy fascia.
      add(box, this.ledRed, cx, g0 + CANOPY_H + 0.14, cy, cw + 0.1, 0.09, cd + 0.1);
      // Recessed glowing LED soffit downlight panels over the fuel lanes (eliminates black underside).
      const cols = Math.max(3, Math.floor((L.along ? cw : cd) / 3.2));
      for (let i = 0; i < cols; i++) {
        const t = ((i + 0.5) / cols - 0.5) * ((L.along ? cw : cd) - 2.4);
        for (const off of [-2.2, 2.2]) {
          const lx = L.along ? cx + t : cx + off, lz = L.along ? cy + off : cy + t;
          add(box, this.ledWhite, lx, g0 + CANOPY_H - 0.025, lz, L.along ? 0.9 : 0.45, 0.03, L.along ? 0.45 : 0.9);
        }
      }
      // Illuminated GAS & GO fascia lightboxes centered on all 4 sides of the canopy (proud of fascia trim).
      const fY = g0 + CANOPY_H + 0.42;
      const addFascia = (x: number, z: number, span: number, ry: number, alongZ: boolean) => {
        const w = Math.min(3.4, span * 0.55), h = 0.54;
        add(box, basalt, x, fY - h / 2 - 0.02, z, alongZ ? 0.06 : w + 0.08, h + 0.04, alongZ ? w + 0.08 : 0.06);
        const m = new THREE.Mesh(upright, this.fasciaMat);
        const n = 0.036;
        m.position.set(x + Math.sin(ry) * n, fY, z + Math.cos(ry) * n);
        m.scale.set(w, h, 1); m.rotation.y = ry;
        m.updateMatrix(); m.matrixAutoUpdate = false; group.add(m);
      };
      addFascia(cx, c.y1 + 0.075, cw, 0, false);
      addFascia(cx, c.y0 - 0.075, cw, Math.PI, false);
      addFascia(c.x1 + 0.075, cy, cd, Math.PI / 2, true);
      addFascia(c.x0 - 0.075, cy, cd, -Math.PI / 2, true);
      // Top-down canopy roof graphic.
      const [tw, td] = L.along ? [cw, cd] : [cd, cw];
      add(flat, canopyTop, cx, g0 + CANOPY_H + CANOPY_T + 0.025, cy, tw * 0.96, 1, td * 0.96, quarter);

      // 2. Pump islands, yellow safety bollards, stepped basalt columns & column waste/squeegee caddies.
      for (const isl of L.islands) {
        const ix = (isl.x0 + isl.x1) / 2, iy = (isl.y0 + isl.y1) / 2, ig = groundAt(ix, iy);
        add(box, concrete, ix, ig, iy, isl.x1 - isl.x0, 0.22, isl.y1 - isl.y0);
        add(box, trim, ix, ig + 0.2, iy, isl.x1 - isl.x0 - 0.06, 0.04, isl.y1 - isl.y0 - 0.06);
        const ends = L.along ? [[isl.x0 + 0.35, iy], [isl.x1 - 0.35, iy]] : [[ix, isl.y0 + 0.35], [ix, isl.y1 - 0.35]];
        for (const [px, py] of ends) {
          add(box, slate, px, ig + 0.22, py, 0.48, 0.52, 0.48);
          add(box, basalt, px, ig + 0.74, py, 0.34, CANOPY_H - 0.74, 0.34);
          add(box, red, px, ig + 0.85, py, L.along ? 0.37 : 0.14, CANOPY_H - 1.1, L.along ? 0.14 : 0.37);
          // Safety-yellow corner bollards guarding each column end.
          const bx = L.along ? (px < ix ? isl.x0 + 0.1 : isl.x1 - 0.1) : px;
          const by = L.along ? py : (py < iy ? isl.y0 + 0.1 : isl.y1 - 0.1);
          for (const side of [-0.42, 0.42]) {
            const ox = L.along ? bx : bx + side, oy = L.along ? by + side : by;
            add(box, bollardYellow, ox, ig + 0.22, oy, 0.11, 0.82, 0.11);
            add(box, basalt, ox, ig + 1.02, oy, 0.12, 0.05, 0.12);
          }
        }
      }

      // 3. Branded multi-grade fuel dispensers with backlit LCD/grade faces, topper valance & dual hoses.
      L.pumps.forEach((p, pi) => {
        const pg = groundAt(p.x, p.y);
        const [w, d] = L.along ? [0.84, 0.52] : [0.52, 0.84];
        add(box, trim, p.x, pg + 0.22, p.y, w + 0.04, 0.12, d + 0.04);
        add(box, basalt, p.x, pg + 0.34, p.y, w, 1.54, d);
        // Crimson side pillars + gold valance stripe + red canopy topper.
        for (const side of [-1, 1]) {
          const sx = L.along ? p.x + side * (w / 2 - 0.05) : p.x;
          const sz = L.along ? p.y : p.y + side * (d / 2 - 0.05);
          add(box, red, sx, pg + 0.34, sz, L.along ? 0.1 : d + 0.03, 1.54, L.along ? d + 0.03 : 0.1);
          // Fuel hose & nozzle holster hanging down each side of the pump.
          const hx = L.along ? p.x + side * (w / 2 + 0.06) : p.x;
          const hz = L.along ? p.y : p.y + side * (d / 2 + 0.06);
          add(box, dark, hx, pg + 0.65, hz, 0.07, 0.88, 0.07);
          add(box, basalt, hx, pg + 1.48, hz, 0.11, 0.14, 0.11);
        }
        add(box, gold, p.x, pg + 1.88, p.y, w + 0.05, 0.06, d + 0.05);
        add(box, red, p.x, pg + 1.94, p.y, w + 0.08, 0.24, d + 0.08);
        // Detailed dispenser face on both drive-up sides of the island.
        const pMat = this.pumpMats[pi % this.pumpMats.length];
        for (const side of [-1, 1]) {
          const m = new THREE.Mesh(upright, pMat);
          const off = 0.268;
          m.position.set(L.along ? p.x : p.x + side * off, pg + 1.11, L.along ? p.y + side * off : p.y);
          m.scale.set(0.64, 1.44, 1);
          m.rotation.y = L.along ? (side > 0 ? 0 : Math.PI) : (side > 0 ? Math.PI / 2 : -Math.PI / 2);
          m.updateMatrix(); m.matrixAutoUpdate = false; group.add(m);
        }
      });

      // 4. Corner illuminated price pylon (vertical LED cabinet + eye-level hidden top-down cap).
      const sg = L.sign, gy = groundAt(sg.x, sg.y);
      add(box, concrete, sg.x, gy, sg.y, 0.62, 0.46, 0.62);
      add(box, basalt, sg.x, gy + 0.46, sg.y, 0.44, 0.08, 0.44);
      add(box, slate, sg.x, gy + 0.54, sg.y, 0.34, 3.6, 0.34);
      add(box, red, sg.x, gy + 0.65, sg.y, L.along ? 0.38 : 0.14, 3.4, L.along ? 0.14 : 0.38);
      const cabY = gy + 4.12, cabH = 3.05, cabW = 2.24, cabD = 0.46;
      const [sxW, sxD] = L.along ? [cabD, cabW] : [cabW, cabD];
      add(box, basalt, sg.x, cabY, sg.y, sxW, cabH, sxD);
      add(box, red, sg.x, cabY + cabH, sg.y, sxW + 0.08, 0.16, sxD + 0.08);
      add(box, gold, sg.x, cabY - 0.07, sg.y, sxW + 0.04, 0.07, sxD + 0.04);
      const faceY = cabY + cabH / 2, faceOff = cabD / 2 + 0.008;
      for (const side of [-1, 1]) {
        const m = new THREE.Mesh(upright, this.pylonMat);
        m.position.set(L.along ? sg.x + side * faceOff : sg.x, faceY, L.along ? sg.y : sg.y + side * faceOff);
        m.scale.set(cabW - 0.12, cabH - 0.14, 1);
        m.rotation.y = L.along ? (side > 0 ? Math.PI / 2 : -Math.PI / 2) : (side > 0 ? 0 : Math.PI);
        m.updateMatrix(); m.matrixAutoUpdate = false; group.add(m);
      }
      const cap = new THREE.Group();
      const [pw, pd] = L.along ? [2.35, 1.85] : [1.85, 2.35];
      const capBox = new THREE.Mesh(box, basalt);
      capBox.position.set(sg.x, cabY + cabH + 0.16, sg.y); capBox.scale.set(pw, 0.12, pd);
      capBox.updateMatrix(); capBox.matrixAutoUpdate = false; cap.add(capBox);
      const capFace = new THREE.Mesh(flat, signTop);
      capFace.position.set(sg.x, cabY + cabH + 0.29, sg.y); capFace.scale.set(2.26, 1, 1.76); capFace.rotation.y = quarter;
      capFace.updateMatrix(); capFace.matrixAutoUpdate = false; cap.add(capFace);
      group.add(cap);
      this.topCaps.push(cap);

      // 5. Storefront architectural facade + cantilevered canopy + subtle Barad-dûr twin-spire Eye crown.
      addGasStorefront(group, lot, L, this.storeMats);

      markBuilding(group, lot.id);
      scene.add(group);
      this.glows.push({ x: cx, y: cy, size: Math.max(cw, cd) * 1.45 });
      this.glows.push({ x: sg.x, y: sg.y, size: 7.5 });
    }
    onEyeLevel((eyes) => { for (const c of this.topCaps) c.visible = !eyes; });
  }

  /** Canopy LEDs, soffit lights, price pylon, pumps, and the glowing Eye of Oil at dusk & night. */
  putGlows(layer: ParticleLayer, night: number, v: { x0: number; y0: number; x1: number; y1: number }): void {
    this.pylonMat.emissiveIntensity = 0.14 + night * 0.78;
    this.fasciaMat.emissiveIntensity = 0.16 + night * 0.76;
    this.ledRed.emissiveIntensity = 0.22 + night * 1.05;
    this.ledWhite.emissiveIntensity = 0.35 + night * 0.9;
    this.storeMats.ledRed.emissiveIntensity = 0.22 + night * 1.05;
    this.storeMats.ledWhite.emissiveIntensity = 0.3 + night * 0.85;
    this.storeMats.fascia.emissiveIntensity = 0.16 + night * 0.78;
    this.storeMats.eye.emissiveIntensity = 0.38 + night * 1.15;
    const pk = 0.14 + night * 0.55;
    for (const pm of this.pumpMats) pm.emissiveIntensity = pk;
    if (night < 0.05) return;
    for (const g of this.glows) {
      if (g.x < v.x0 - 20 || g.x > v.x1 + 20 || g.y < v.y0 - 20 || g.y > v.y1 + 20) continue;
      layer.put(g.x, g.y, 0.07, g.size, 1, 0, 1, 0.92, 0.78, 0.55 * night);
    }
  }
}
