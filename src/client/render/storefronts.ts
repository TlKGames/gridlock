// In-world storefronts: a lit doorway (or roller door for drive-in services), a colored fascia
// along the street side, and the shop's name: on its awning in a modern town (shopAwnings.ts), on a
// sign board over the sidewalk, the fascia and a blade by the door in an older one. Unsold
// properties get a FOR SALE board out front. Signs lie flat and read north-up from the camera.
import { rainIndex } from './rainCover';
import { StorefrontBatch } from './storefrontBatch';
import { markBuilding } from './buildingPicking';
import { playerFade } from './playerFade';
import { onEyeLevel } from './eyeLevel';
import * as THREE from 'three';
import { PROPERTIES, SERVICES, STUDIOS } from '../../shared/packs';
import { studioColor } from '../../shared/world/studios';
import { signWidth } from '../../shared/world/atms';
import { type City, DIR_VEC, type Lot, type Place } from '../../shared/world/cityTypes';
import { VERBS } from '../../shared/verbs';
import { groundAt } from '../../shared/world/terrain';
import { WORLD } from '../../shared/world/worldSpec';
import { forSaleTopTexture, forSaleUprightTexture } from './commercialSignArt';
import { buildForSaleFaces, buildForSaleHardware, buildForSaleTopBacking } from './commercialSigns';
import type { ParticleLayer } from './particles';
import { signMaterial } from './roadSignArt';
import { ShopAwnings } from './shopAwnings';
import { premisesSigns } from './harbourPremises';

const texCache = new Map<string, THREE.CanvasTexture>();

function signTexture(text: string, bg: string, fg: string): THREE.CanvasTexture {
  const key = `${text}|${bg}|${fg}`;
  const hit = texCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = Math.max(256, text.length * 56);
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, c.width, c.height);
  if (WORLD.modern) {
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 6;
    ctx.strokeRect(5, 5, c.width - 10, c.height - 10);
    ctx.font = '700 62px Bahnschrift, "Segoe UI", sans-serif';
  } else {
    // A painted board: the grain of its planks, a hand-ruled border in the lettering's color,
    // and slab-serif capitals.
    for (let y = 0; y < c.height; y += 24) { ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(0, y, c.width, 2); }
    ctx.strokeStyle = fg;
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 3;
    ctx.strokeRect(9, 9, c.width - 18, c.height - 18);
    ctx.globalAlpha = 1;
    ctx.font = '700 58px Rockwell, "Rockwell Extra Bold", Georgia, "Times New Roman", serif';
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.strokeText(text, c.width / 2, c.height / 2 + 3);
  ctx.fillStyle = fg;
  ctx.fillText(text, c.width / 2, c.height / 2 + 3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}

const readableInk = (bg: string) => {
  const n = parseInt(bg.slice(1), 16);
  const lum = ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255;
  return lum > 0.6 ? '#141414' : '#ffffff';
};

const flatGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const boxGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
const planeGeo = new THREE.PlaneGeometry(1, 1);

interface Glow { x: number; y: number; r: number; g: number; b: number; size: number }

export class Storefronts {
  private frames = new StorefrontBatch(boxGeo, new THREE.MeshLambertMaterial());
  private openings = new StorefrontBatch(boxGeo, new THREE.MeshBasicMaterial());
  private backings = new StorefrontBatch(boxGeo, playerFade.wrap(new THREE.MeshLambertMaterial()));
  private saleHardware: StorefrontBatch | null = null;
  private saleTopBacking: StorefrontBatch | null = null;
  private saleFlat: StorefrontBatch;
  private saleUpright: StorefrontBatch;
  private glows: Glow[] = [];
  /** Signs for one view or the other: flat boards read from above, upright ones from the street. */
  private flat: THREE.Object3D[] = [];
  private upright: THREE.Object3D[] = [];
  /** A modern town names its shops on their awnings (shopAwnings.ts) instead of on boards. */
  private awnings: ShopAwnings;

  constructor(private scene: THREE.Scene, private city: City) {
    this.awnings = new ShopAwnings(rainIndex(scene).replace('shops'));
    const topMat = new THREE.MeshBasicMaterial({ map: forSaleTopTexture(WORLD.modern) });
    this.saleFlat = new StorefrontBatch(flatGeo, topMat);
    if (WORLD.modern) {
      const vcMat = new THREE.MeshLambertMaterial({ vertexColors: true });
      this.saleHardware = new StorefrontBatch(buildForSaleHardware(), vcMat);
      this.saleTopBacking = new StorefrontBatch(buildForSaleTopBacking(), vcMat);
      this.saleUpright = new StorefrontBatch(buildForSaleFaces(), signMaterial(forSaleUprightTexture()));
    } else {
      this.saleUpright = new StorefrontBatch(planeGeo, topMat);
    }
    for (const s of city.services) {
      const spec = SERVICES[s.spec];
      const t = VERBS[spec.verb];
      if (t.site === 'compound' || t.site === 'clearing' || t.site === 'grounds') continue;
      this.front(s, city.lots[s.lot], spec.signText, spec.sign, !!t.garage, t.site === 'forecourt');
    }
    for (const p of city.properties) {
      const spec = PROPERTIES[p.spec];
      const lot = city.lots[p.lot];
      if (spec.signText) this.front(p, lot, spec.signText, spec.signColor ?? '#444444', false);
      this.forSaleBoard(p, lot);
    }
    for (const s of city.studios ?? []) this.front(s, city.lots[s.lot], STUDIOS[s.spec].sign, studioColor(STUDIOS[s.spec]), false);
    // A fishing harbor's premises that aren't properties: their names (harbourPremises.ts).
    premisesSigns(scene, city, this.awnings);
    this.awnings.build(scene);
    this.frames.build(scene);
    this.openings.build(scene);
    this.saleHardware?.build(scene);
    const topBackingMeshes = this.saleTopBacking?.build(scene) ?? [];
    this.flat.push(...this.backings.build(scene), ...topBackingMeshes, ...this.saleFlat.build(scene));
    const uprightSales = this.saleUpright.build(scene);
    if (!WORLD.modern) this.upright.push(...uprightSales);
    onEyeLevel((eyes) => {
      for (const o of this.flat) o.visible = !eyes;
      for (const o of this.upright) o.visible = eyes;
    });
  }

  /** Door, fascia and sign on the street side of a building (`forecourt`: architectural canopy drawn by GasStations). */
  private front(place: Place, lot: Lot, text: string, color: string, garage: boolean, forecourt = false): void {
    const b = lot.building?.rect;
    if (!b || lot.front < 0) return;
    const [dx, dy] = DIR_VEC[lot.front];
    const along = dy !== 0; // facade runs along x when facing north/south
    const facadeLen = along ? b.x1 - b.x0 : b.y1 - b.y0;
    // Door center on the wall (place.x/y sits just outside the door).
    const wx = place.x - dx * 0.9, wy = place.y - dy * 0.9;
    const doorW = garage ? Math.min(6, facadeLen * 0.5) : 2.2, doorH = garage ? 3.4 : 2.6;
    const base = groundAt((b.x0+b.x1)/2,(b.y0+b.y1)/2);
    const frame = (tint: string, x: number, y: number, z: number, sx: number, sy: number, sz: number) =>
      this.frames.add(lot.id, tint, x, base+y, z, sx, sy, sz);
    if (place.counter) {
      // Walk-in: an open doorway, two posts and a lintel round the 1.6 m gap in the wall (world/interiors.ts).
      for (const s of [-1, 1]) {
        const o = s * 0.92;
        frame(color, wx + dx * 0.12 + (along ? o : 0), 0, wy + dy * 0.12 + (along ? 0 : o), 0.24, doorH + 0.3, 0.24);
      }
      frame(color, wx + dx * 0.12, doorH, wy + dy * 0.12, along ? 2.1 : 0.25, 0.3, along ? 0.25 : 2.1);
    } else {
      // Doorway: frame + glowing opening (a roller door for drive-in services).
      frame(color, wx + dx * 0.12, 0, wy + dy * 0.12, along ? doorW + 0.5 : 0.25, doorH + 0.3, along ? 0.25 : doorW + 0.5);
      this.openings.add(lot.id, garage ? '#2b2a27' : '#ffd9a0', wx + dx * 0.26, base, wy + dy * 0.26, along ? doorW : 0.06, doorH, along ? 0.06 : doorW);
    }
    if (garage && WORLD.modern) {
      for (let k = 0; k < 6; k++) frame('#8f9296', wx + dx * 0.3, 0.4 + k * 0.5, wy + dy * 0.3, along ? doorW : 0.04, 0.06, along ? 0.04 : doorW);
    } else if (garage) {
      // Barn doors: two leaves of boards, each with a Z of bracing.
      frame('#6a4a2e', wx + dx * 0.28, 0, wy + dy * 0.28, along ? doorW : 0.05, doorH, along ? 0.05 : doorW);
      for (const s of [-1, 1]) {
        const o = s * doorW / 4;
        for (const yy of [0.4, doorH - 0.5]) frame('#4a321e', wx + dx * 0.33 + (along ? o : 0), yy, wy + dy * 0.33 + (along ? 0 : o), along ? doorW / 2 - 0.2 : 0.04, 0.16, along ? 0.04 : doorW / 2 - 0.2);
      }
      frame('#4a321e', wx + dx * 0.33, 0, wy + dy * 0.33, along ? 0.1 : 0.05, doorH, along ? 0.05 : 0.1);
    }
    // Forecourt kiosks (gas stations) draw their own architectural canopy & tower signage (gasStorefront.ts).
    if (forecourt && WORLD.modern) {
      this.glows.push({ x: wx + dx * 2.4, y: wy + dy * 2.4, r: 1, g: 0.8, b: 0.5, size: 5 });
      return;
    }
    // Fascia band along the frontage (the awning carries the color where there is one).
    const awned = WORLD.modern && !lot.building?.obb;
    const fx = (b.x0 + b.x1) / 2, fy = (b.y0 + b.y1) / 2;
    const fcx = dx !== 0 ? (dx > 0 ? b.x1 : b.x0) + dx * 0.15 : fx, fcy = dy !== 0 ? (dy > 0 ? b.y1 : b.y0) + dy * 0.15 : fy;
    if (!awned) frame(color, fcx, doorH + 0.5, fcy, along ? facadeLen * 0.92 : 0.3, 1.1, along ? 0.3 : facadeLen * 0.92);
    // Sign board over the sidewalk, flat so it reads from above, its long side along the facade and
    // kept within it. On east/west fronts it turns a quarter so the text's top points at the wall.
    const w = signWidth(text, facadeLen), h = 2.2;
    const lo = (along ? b.x0 : b.y0) + w / 2, hi = (along ? b.x1 : b.y1) - w / 2;
    const mid = Math.min(Math.max(along ? wx : wy, lo), Math.max(lo, hi));
    const sx = along ? mid : wx + dx * 1.6, sy = along ? wy + dy * 1.6 : mid;
    const c = new THREE.Color(color);
    this.glows.push({ x: sx, y: sy, r: c.r, g: c.g, b: c.b, size: w * 1.6 });
    if (!garage) this.glows.push({ x: wx + dx * 2.4, y: wy + dy * 2.4, r: 1, g: 0.8, b: 0.5, size: 5 });
    if (awned) {
      const curb = this.city.blocks[lot.block]?.rect ?? lot.rect;
      this.awnings.add({ b, curb, dx, dy, door: along ? wx : wy, doorH: base+doorH, text, color, seed: lot.id });
      return;
    }
    // It hangs over the sidewalk, so it opens up over the player (playerFade.ts).
    const sign = playerFade.wrap(new THREE.MeshBasicMaterial({ map: signTexture(text, color, readableInk(color)) }));
    const board = new THREE.Mesh(flatGeo, sign);
    board.position.set(sx, base + doorH + 1.4, sy);
    board.scale.set(w, 1, h);
    if (!along) board.rotation.y = dx > 0 ? Math.PI / 2 : -Math.PI / 2;
    markBuilding(board, lot.id);
    this.scene.add(board);
    this.flat.push(board);
    this.backings.add(lot.id, '#2a2c30', sx, base + doorH + 1.25, sy, along ? w + 0.2 : h + 0.2, 0.14, along ? h + 0.2 : w + 0.2);
    this.standing(text, color, along, dx, dy, along ? mid : fcx, along ? fcy : mid, facadeLen, base + doorH, along ? wx : wy, doorW, b);
  }

  /** The signs you read standing in the street (seen out of your own eyes; from above the flat
   *  board does): the name on the face of the fascia, and a blade sign standing out from the wall
   *  beside the door, so it reads walking along the sidewalk too. (cx, cy) is the fascia's center
   *  across the frontage, `door` the door's place along it. */
  private standing(text: string, color: string, along: boolean, dx: number, dy: number, cx: number, cy: number,
    facadeLen: number, doorH: number, door: number, doorW: number, b: { x0: number; y0: number; x1: number; y1: number }): void {
    const tex = signTexture(text, color, readableInk(color));
    const aspect = (tex.image as HTMLCanvasElement).width / (tex.image as HTMLCanvasElement).height;
    const mat = new THREE.MeshBasicMaterial({ map: tex });
    const face = Math.atan2(dx, dy);
    const put = (x: number, y: number, z: number, sx: number, sy: number, turn: number) => {
      const m = new THREE.Mesh(planeGeo, mat);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, 1);
      m.rotation.y = turn;
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      m.visible = false;
      this.scene.add(m);
      this.upright.push(m);
    };
    // On the fascia (doorH + 0.5 up, 1.1 tall, 0.3 deep), just proud of its face.
    const fw = Math.min(facadeLen * 0.88, 0.9 * aspect), fh = fw / aspect, fy = doorH + 1.05;
    put(cx + dx * 0.17, fy, cy + dy * 0.17, fw, fh, face);
    // The blade: out from the fascia beside the door, a face either way along the sidewalk.
    const out = 1.3, bh = Math.max(0.3, Math.min(0.7, out / aspect)), bw = Math.min(out, bh * aspect);
    const lo = (along ? b.x0 : b.y0) + 0.4, hi = (along ? b.x1 : b.y1) - 0.4;
    const at = Math.min(hi, Math.max(lo, door + doorW / 2 + 0.9));
    const ox = along ? at : cx + dx * (0.17 + bw / 2), oz = along ? cy + dy * (0.17 + bw / 2) : at;
    for (const s of [1, -1]) {
      const turn = along ? s * Math.PI / 2 : (s > 0 ? 0 : Math.PI);
      put(ox + (along ? s * 0.012 : 0), fy - 0.75, oz + (along ? 0 : s * 0.012), bw, bh, turn);
    }
  }

  /** A realtor board in the front yard / on the sidewalk, hidden once the property is bought. */
  private forSaleBoard(place: Place, lot: Lot): void {
    if (lot.front < 0) return;
    const [dx, dy] = DIR_VEC[lot.front];
    const r = lot.rect;
    const edgeX = dx > 0 ? r.x1 : dx < 0 ? r.x0 : place.x, edgeY = dy > 0 ? r.y1 : dy < 0 ? r.y0 : place.y;
    const side = 3.5;
    // Walk-in places: out on the sidewalk beside the door (the lot's edge can be inside the shop),
    // on the side away from the ATM.
    const x = place.counter ? place.x + dx * 0.8 - (dy !== 0 ? side : 0) : edgeX - dx * 1.2 + (dy !== 0 ? side : 0);
    const y = place.counter ? place.y + dy * 0.8 - (dx !== 0 ? side : 0) : edgeY - dy * 1.2 + (dx !== 0 ? side : 0);
    const g = groundAt(x, y);
    if (WORLD.modern && this.saleHardware && this.saleTopBacking) {
      const turn = Math.atan2(dx, dy);
      this.saleHardware.add(lot.id, '#ffffff', x, g, y, 1, 1, 1, turn, place.id);
      this.saleUpright.add(lot.id, '#ffffff', x, g, y, 1, 1, 1, turn, place.id);
      this.saleTopBacking.add(lot.id, '#ffffff', x, g, y, 1, 1, 1, 0, place.id);
      this.saleFlat.add(lot.id, '#ffffff', x, g + 2.405, y, 2.6, 1, 0.95, 0, place.id);
      return;
    }
    this.frames.add(lot.id, '#5a4026', x, g, y, 0.12, 2.2, 0.12, 0, place.id);
    this.saleFlat.add(lot.id, '#ffffff', x, g + 2.25, y, 2.6, 1, 0.95, 0, place.id);
    for (const s of [1, -1]) {
      this.saleUpright.add(lot.id, '#ffffff', x + s * dx * 0.07, g + 1.9, y + s * dy * 0.07,
        1.2, 0.45, 1, Math.atan2(s * dx, s * dy), place.id);
    }
  }

  setOwners(owners: Map<number, string>): void {
    this.frames.setOwners(owners);
    this.saleHardware?.setOwners(owners);
    this.saleTopBacking?.setOwners(owners);
    this.saleFlat.setOwners(owners);
    this.saleUpright.setOwners(owners);
  }

  /** Night glow under signs and light spilling out of open doors. */
  putGlows(layer: ParticleLayer, night: number, v: { x0: number; y0: number; x1: number; y1: number }): void {
    this.awnings.setLit(night);
    if (night < 0.05) return;
    for (const g of this.glows) {
      if (g.x < v.x0 || g.x > v.x1 || g.y < v.y0 || g.y > v.y1) continue;
      layer.put(g.x, g.y, groundAt(g.x,g.y) + 0.07, g.size, 1, 0, g.r, g.g, g.b, 0.35 * night);
    }
  }
}
