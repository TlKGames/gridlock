import {groundAt} from '../../shared/world/terrain';
// What players have put down in their rooms (shared/placing.ts): each thing as its furniture model
// (art/grow.py), drawn while its room is the open one; a lamp's light on what's under it; and the
// ghost of what you're placing (game/build.ts), green where it fits, red where it doesn't.
import * as THREE from 'three';
import { ITEMS } from '../../shared/packs';
import { footOf, type Placed, placeSpec } from '../../shared/placing';
import type { PlaceSpec } from '../../shared/packs/types';
import { furnitureModel } from './models';
import { fixture, crop } from './growProps';
import type { ParticleLayer } from './particles';

/** Metalness and roughness by material name (art/materials.py); anything else is matte. */
const METAL: Record<string, [number, number]> = { chrome: [1, 0.12], steel: [0.8, 0.4], grow_shade: [0.85, 0.35], grow_clamp: [0.3, 0.45], grow_pot: [0, 0.55] };

export class PlacedView {
  private root = new THREE.Group();
  private drawn = new Map<number, THREE.Object3D>();
  private materials = new Map<string, THREE.Material>();
  private list: Placed[] = [];
  private ghost: { obj: THREE.Object3D; i: number } | null = null;
  private okMat = new THREE.MeshBasicMaterial({ color: '#5fe07a', transparent: true, opacity: 0.45, depthWrite: false });
  private noMat = new THREE.MeshBasicMaterial({ color: '#ff5a4a', transparent: true, opacity: 0.45, depthWrite: false });
  private open = -1;

  constructor(scene: THREE.Scene) { scene.add(this.root); }

  /** The whole list, as the server sent it. */
  set(list: Placed[]): void {
    this.list = list;
    const keep = new Map(list.map((p) => [p.id, p]));
    for (const [id, o] of this.drawn) if (!keep.has(id) || keep.get(id)?.stage !== o.userData.stage || keep.get(id)?.wilt !== o.userData.wilt) { this.root.remove(o); this.drawn.delete(id); }
    for (const p of list) if (!this.drawn.has(p.id)) this.draw(p);
    this.show(this.open);
  }

  get all(): readonly Placed[] { return this.list; }

  /** Shows what's in room k (the open one: render/interiors.ts openIndex), hides the rest. */
  show(k: number): void {
    this.open = k;
    for (const p of this.list) { const o = this.drawn.get(p.id); if (o) o.visible = p.k === k; }
  }

  private draw(p: Placed): void {
    const spec = placeSpec(p.i);
    if (!spec) return;
    const o = this.model(spec, (part) => this.material(part.material, part.color, part.role));
    o.userData.stage = p.stage;
    o.userData.wilt = p.wilt;
    if (p.stage !== undefined) crop(o, spec.model, p.stage, !!p.wilt, color => this.material(color, new THREE.Color(color), 'fixed'));
    o.position.set(p.x, groundAt(p.x,p.y), p.y);
    o.rotation.y = -p.r * Math.PI / 2;
    o.visible = p.k === this.open;
    this.root.add(o);
    this.drawn.set(p.id, o);
  }

  /** Its model, or a plain stand-in (a box its size) if the model isn't built yet. */
  private model(spec: PlaceSpec, mat: (part: { material: string; color: THREE.Color; role: string }) => THREE.Material): THREE.Object3D {
    const g = new THREE.Group(), model = furnitureModel(spec.model);
    if (model) {
      for (const part of model.parts) {
        const m = new THREE.Mesh(part.geometry, mat(part));
        m.castShadow = true;
        g.add(m);
      }
      return g;
    }
    if (fixture(g, spec.model, (color, lit) => mat({ material: color, color: new THREE.Color(color), role: lit ? 'lamp' : 'fixed' }))) return g;
    const [w, d] = footOf(spec, 0);
    const box = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, spec.h, d * 0.7), mat({ material: 'stand-in', color: new THREE.Color('#3a3b3e'), role: 'fixed' }));
    box.position.y = spec.h / 2;
    g.add(box);
    return g;
  }

  private material(name: string, color: THREE.Color, role: string): THREE.Material {
    const key = `${role}:${name}`;
    let m = this.materials.get(key);
    if (!m) {
      const [metalness, roughness] = METAL[name] ?? [0, 0.8];
      m = role === 'lamp'
        ? new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 2.2, roughness: 0.3 })
        : new THREE.MeshStandardMaterial({ color, metalness, roughness });
      this.materials.set(key, m);
    }
    return m;
  }

  /** The thing you're placing, where it would land (null: none). */
  setGhost(g: { i: number; x: number; y: number; r: number; ok: boolean } | null): void {
    if (!g) { if (this.ghost) { this.root.remove(this.ghost.obj); this.ghost = null; } return; }
    if (this.ghost?.i !== g.i) {
      if (this.ghost) this.root.remove(this.ghost.obj);
      const spec = placeSpec(g.i);
      if (!spec) return;
      this.ghost = { obj: this.model(spec, () => this.okMat), i: g.i };
      this.root.add(this.ghost.obj);
    }
    const o = this.ghost.obj, mat = g.ok ? this.okMat : this.noMat;
    o.traverse((c) => { if (c instanceof THREE.Mesh) c.material = mat; });
    o.position.set(g.x, groundAt(g.x,g.y)+0.01, g.y);
    o.rotation.y = -g.r * Math.PI / 2;
  }

  /** Lamps throw a warm pool of light on what's under them, in the open room. */
  putGlows(layer: ParticleLayer): void {
    for (const p of this.list) {
      const spec = placeSpec(p.i);
      if (p.k !== this.open || !spec?.light) continue;
      layer.put(p.x, p.y, groundAt(p.x,p.y)+0.03, spec.light, 1, 0, 1, 0.8, 0.5, 0.16);
    }
  }

  /** What `i` is called, for prompts. */
  static nameOf(i: number): string { return ITEMS[i]?.name ?? 'it'; }
}
