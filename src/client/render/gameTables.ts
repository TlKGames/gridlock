import {groundAt} from '../../shared/world/terrain';
// The card and casino tables as furniture (art/furniture.py models, loaded by render/models.ts):
// each table spot (world/tables.ts) gets its game's model, stretched to the spot's footprint and
// turned so its dealer's side is away from where you stand (a slot machine's front toward you),
// with its game's layout printed on the felt (render/feltPrint.ts); chairs round the poker and
// blackjack tables, a stool at each slot machine. Interiors (render/interiors.ts) leaves these
// props out of its plain boxes.
import * as THREE from 'three';
import { TABLES } from '../../shared/packs';
import type { GameKind } from '../../shared/packs/types';
import { SEATED_GAMES } from '../../shared/world/seats';
import type { City } from '../../shared/world/cityTypes';
import type { TableSpot } from '../../shared/world/tables';
import { feltTexture, reelTexture, signTexture } from './feltPrint';
import { jukeboxSeen, jukeboxTexture } from './jukeboxFace';
import { kenoTexture } from './kenoFace';
import { arcadeGame } from '../../shared/arcade';
import { arcadeBoardTexture, arcadeScreenTexture, arcadeSeen, glowMaterial, marqueeTexture } from './arcadeFace';
import { shown } from './interiors';
import { furnitureModel, type Model, type ModelPart } from './models';

const DEFAULT: Record<GameKind, string> = {
  holdem: 'card_table', draw: 'card_table', stud: 'card_table', blackjack: 'blackjack', twentyone: 'blackjack_wood',
  roulette: 'roulette', craps: 'craps', hazard: 'dice_table', faro: 'faro', slots: 'slots',
  pool: 'pool_table', darts: 'dartboard', shuffleboard: 'shuffleboard', jukebox: 'jukebox', keno: 'keno',
  arcade: 'arcade_cabinet',
};
/** Models kept at their own size, their front toward you (a slot machine, a dartboard on its wall, a
 *  jukebox, a keno screen on its wall or a keno machine on the bar, an arcade cabinet, its board). */
const UPRIGHT = new Set(['slots', 'dartboard', 'jukebox', 'keno', 'keno_counter', 'arcade_cabinet', 'score_board']);
/** A game's model when its machine stands on a counter (the spot's prop has `on`). */
const ON_COUNTER: Partial<Record<GameKind, string>> = { keno: 'keno_counter' };
/** Games played sitting down (chairs for you and the others; at blackjack, for you): world/seats.ts. */
const SEATED = SEATED_GAMES;
const METAL: Record<string, [number, number]> = { chrome: [1, 0.12], brass: [0.9, 0.3], stainless: [0.85, 0.3], steel: [0.8, 0.4], glass: [0.1, 0.05] };

/** The model a table is drawn with. */
export const tableModel = (spot: TableSpot): string =>
  (spot.prop?.on ? ON_COUNTER[TABLES[spot.spec].game] : undefined) ?? TABLES[spot.spec].model ?? DEFAULT[TABLES[spot.spec].game];

export class GameTables {
  /** The table props drawn here (Interiors skips them). */
  readonly drawn = new Set<object>();
  private materials = new Map<string, THREE.Material>();
  /** Each room's tables and chairs, by interior index: drawn only while the room's open (hidden in
   *  a shut building they'd still cost a draw call a part). */
  private rooms = new Map<number, THREE.Object3D[]>();

  constructor(private scene: THREE.Scene, private city: City) {
    city.tables.forEach((spot, k) => this.table(spot, k));
  }

  /** Shows or hides a room's tables (render/interiors.ts, as it opens and shuts the room). */
  show(interior: number, on: boolean): void {
    for (const g of this.rooms.get(interior) ?? []) shown(g, on);
  }

  /** Adds a table's model or a seat to the scene, with its room's when it's in one. */
  private put(g: THREE.Object3D, interior: number | undefined): void {
    if (interior !== undefined) {
      shown(g, false);
      let list = this.rooms.get(interior);
      if (!list) this.rooms.set(interior, list = []);
      list.push(g);
    }
    this.scene.add(g);
  }

  private table(spot: TableSpot, k: number): void {
    const spec = TABLES[spot.spec];
    const id = tableModel(spot);
    const model = furnitureModel(id);
    if (!model) return;
    if (spot.prop) this.drawn.add(spot.prop);
    const r = spot.rect;
    const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
    const slot = UPRIGHT.has(id);
    // The dealer's side (the model's +Z) points away from you; a slot machine's front toward you.
    const dir = { x: (spot.at.x - cx) * (slot ? 1 : -1), y: (spot.at.y - cy) * (slot ? 1 : -1) };
    const along = r.x1 - r.x0 >= r.y1 - r.y0;
    const turns = slot ? [0, Math.PI / 2, Math.PI, -Math.PI / 2] : along ? [0, Math.PI] : [Math.PI / 2, -Math.PI / 2];
    // A shuffleboard table end on: its +X (the far end) away from where you throw.
    const rot = id === 'shuffleboard' ? (along ? (dir.x >= 0 ? 0 : Math.PI) : dir.y >= 0 ? -Math.PI / 2 : Math.PI / 2)
      : turns.reduce((best, a) => (Math.sin(a) * dir.x + Math.cos(a) * dir.y > Math.sin(best) * dir.x + Math.cos(best) * dir.y ? a : best));
    const box = bounds(model);
    const sizeX = box.max.x - box.min.x, sizeZ = box.max.z - box.min.z;
    // Stretched to the footprint (a slot machine keeps its own size, in the middle of its spot).
    const spanX = Math.abs(Math.cos(rot)) > 0.5 ? r.x1 - r.x0 : r.y1 - r.y0;
    const spanZ = Math.abs(Math.cos(rot)) > 0.5 ? r.y1 - r.y0 : r.x1 - r.x0;
    const sx = slot ? 1 : spanX / sizeX, sz = slot ? 1 : spanZ / sizeZ;
    const group = new THREE.Group();
    const place = spot.interior !== undefined ? this.city.interiors[spot.interior]?.place.name.split(',')[0] ?? '' : '';
    for (const part of model.parts) {
      const mesh = new THREE.Mesh(part.geometry, this.material(part, id, spec.name, place, k, box));
      // Indoors: no sun shadows fall on it (render/interiors.ts). (A screen's light on the floor casts none.)
      mesh.castShadow = part.role !== 'arc_glow';
      // A jukebox's screen ticks (its clock, its progress) only while it's being drawn.
      if (part.role === 'jb_screen') { const t = this.city.tables[k].id; mesh.onBeforeRender = () => jukeboxSeen(t); }
      if (part.role === 'arc_screen') { const t = this.city.tables[k].id; mesh.onBeforeRender = () => arcadeSeen(t); }
      group.add(mesh);
    }
    group.scale.set(sx, 1, sz);
    // (Lifted onto the counter it stands on.)
    group.position.set(cx - ((box.min.x + box.max.x) / 2) * sx * Math.cos(rot) - ((box.min.z + box.max.z) / 2) * sz * Math.sin(rot), (spot.prop?.on ?? 0)+groundAt(cx,cy),
      cy + ((box.min.x + box.max.x) / 2) * sx * Math.sin(rot) - ((box.min.z + box.max.z) / 2) * sz * Math.cos(rot));
    group.rotation.y = rot;
    this.put(group, spot.interior);
    // Seats: a stool at a slot machine; chairs for whoever plays sitting down.
    const room = spot.interior;
    if (id === 'slots') this.seat('stool', spot.at.x, spot.at.y, cx, cy, room);
    else if (SEATED.has(spec.game)) {
      const wood = id !== 'poker_oval' && id !== 'blackjack';
      const chair = wood ? 'chair_wood' : 'chair';
      this.seat(chair, spot.at.x, spot.at.y, cx, cy, room);
      // Poker: everyone round the table; house games: the dealer stands.
      if (spec.game !== 'blackjack' && spec.game !== 'twentyone' && spec.game !== 'faro') for (const s of spot.seats) this.seat(chair, s.x, s.y, cx, cy, room);
    }
  }

  /** A chair or stool at (x, y), facing the table's middle. */
  private seat(id: string, x: number, y: number, tx: number, ty: number, room: number | undefined): void {
    const model = furnitureModel(id);
    if (!model) return;
    const g = new THREE.Group();
    for (const part of model.parts) {
      const m = new THREE.Mesh(part.geometry, this.material(part, id, '', '', 0, null));
      m.castShadow = true;
      g.add(m);
    }
    // The model faces -Z (its front, +Y in Blender, is -Z here): turn that toward the table.
    const dx = tx - x, dy = ty - y, d = Math.hypot(dx, dy) || 1;
    g.position.set(x + (dx / d) * 0.05, groundAt(x,y), y + (dy / d) * 0.05);
    g.rotation.y = Math.atan2(-dx, -dy);
    this.put(g, room);
  }

  private material(part: ModelPart, model: string, game: string, house: string, k: number, box: THREE.Box3 | null): THREE.Material {
    if (part.role === 'felt' && box) {
      // Its own print: planar over the felt's footprint, the dealer's side (+Z) at the top.
      const fb = new THREE.Box3().setFromBufferAttribute(part.geometry.getAttribute('position') as THREE.BufferAttribute);
      planarUv(part.geometry, fb);
      const map = feltTexture(model, (fb.max.x - fb.min.x) / Math.max(0.01, fb.max.z - fb.min.z), { house: house.toUpperCase(), game, blackjack: model === 'blackjack' });
      return new THREE.MeshStandardMaterial({ map, roughness: 0.95, metalness: 0 });
    }
    if (part.role === 'screen' || part.role === 'sign') {
      const fb = new THREE.Box3().setFromBufferAttribute(part.geometry.getAttribute('position') as THREE.BufferAttribute);
      frontUv(part.geometry, fb);
      const map = part.role === 'screen' ? reelTexture(k) : signTexture();
      return new THREE.MeshStandardMaterial({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: part.role === 'sign' ? 0.9 : 0.35, roughness: 0.3 });
    }
    // A jukebox's touchscreen (what it's playing), and its neon tubes, lit.
    if (part.role === 'jb_screen') {
      const fb = new THREE.Box3().setFromBufferAttribute(part.geometry.getAttribute('position') as THREE.BufferAttribute);
      frontUv(part.geometry, fb);
      const map = jukeboxTexture(this.city.tables[k].id);
      return new THREE.MeshStandardMaterial({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.8, roughness: 0.2 });
    }
    // A keno screen's monitor: the bar's draw, live.
    if (part.role === 'keno_screen') {
      const fb = new THREE.Box3().setFromBufferAttribute(part.geometry.getAttribute('position') as THREE.BufferAttribute);
      frontUv(part.geometry, fb);
      const map = kenoTexture(this.city.tables[k].id);
      return new THREE.MeshStandardMaterial({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.9, roughness: 0.2 });
    }
    // An arcade cabinet's monitor, marquee and trim, and the high-score board (render/arcadeFace.ts).
    if (part.role === 'arc_screen' || part.role === 'arc_marquee' || part.role === 'arc_board') {
      const fb = new THREE.Box3().setFromBufferAttribute(part.geometry.getAttribute('position') as THREE.BufferAttribute);
      frontUv(part.geometry, fb);
      const t = this.city.tables[k].id, cab = TABLES[this.city.tables[k].spec].cabinet ?? '';
      const map = part.role === 'arc_screen' ? arcadeScreenTexture(this.city, t) : part.role === 'arc_marquee' ? marqueeTexture(cab) : arcadeBoardTexture(this.city, t);
      if (map) return new THREE.MeshStandardMaterial({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: part.role === 'arc_marquee' ? 1.1 : 0.9, roughness: 0.2 });
    }
    if (part.role === 'arc_glow') {
      const fb = new THREE.Box3().setFromBufferAttribute(part.geometry.getAttribute('position') as THREE.BufferAttribute);
      planarUv(part.geometry, fb);
      return glowMaterial(arcadeGame(TABLES[this.city.tables[k]?.spec ?? -1]?.cabinet ?? '')?.colors.main ?? '#7f7fe6');
    }
    if (part.role === 'arc_trim') {
      const cab = TABLES[this.city.tables[k]?.spec ?? -1]?.cabinet ?? '';
      const color = arcadeGame(cab)?.colors.main ?? part.color;
      const key = `arc_trim:${color}`;
      let m = this.materials.get(key);
      if (!m) this.materials.set(key, m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.55, roughness: 0.35 }));
      return m;
    }
    if (part.role === 'neon') {
      const key = `neon:${part.material}`;
      let m = this.materials.get(key);
      if (!m) this.materials.set(key, m = new THREE.MeshStandardMaterial({ color: part.color, emissive: part.color, emissiveIntensity: 1.4, roughness: 0.4 }));
      return m;
    }
    const key = `${part.material}`;
    let m = this.materials.get(key);
    if (!m) {
      const [metalness, roughness] = METAL[part.material] ?? [0, part.material.startsWith('leather') ? 0.55 : 0.75];
      m = new THREE.MeshStandardMaterial({ color: part.color, metalness, roughness });
      this.materials.set(key, m);
    }
    return m;
  }
}

function bounds(model: Model): THREE.Box3 {
  const b = new THREE.Box3();
  for (const p of model.parts) { p.geometry.computeBoundingBox(); b.union(p.geometry.boundingBox!); }
  return b;
}

/** Top-down UVs: u across (from +X, so the print isn't mirrored seen from the player's side), v up
 *  toward +Z (the dealer). (The geometry's shared by every table of the model: the UVs are the same.) */
function planarUv(g: THREE.BufferGeometry, b: THREE.Box3): void {
  const pos = g.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (b.max.x - pos.getX(i)) / (b.max.x - b.min.x || 1);
    uv[i * 2 + 1] = (pos.getZ(i) - b.min.z) / (b.max.z - b.min.z || 1);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** Front-facing UVs (a slot machine's glass and sign, seen from +Z). */
function frontUv(g: THREE.BufferGeometry, b: THREE.Box3): void {
  const pos = g.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getX(i) - b.min.x) / (b.max.x - b.min.x || 1);
    uv[i * 2 + 1] = (pos.getY(i) - b.min.y) / (b.max.y - b.min.y || 1);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
