import * as THREE from 'three';
import type { City } from '../../shared/world/cityTypes';
import { fenceRuns, type FenceRun, type FenceStrike } from '../../shared/world/fenceRuns';
import { groundAt } from '../../shared/world/terrain';
import { Kit } from './industrialKit';
import { Batch, lambert, UNIT } from './instancing';
import { industrialModel } from './models';
import type { ParticleLayer } from './particles';

type Part = { mesh: THREE.InstancedMesh; index: number; original: THREE.Matrix4 };
const key = (x: number, y: number) => Math.fround(x) + ',' + Math.fround(y);

export class FenceView {
  private parts = new Map<string, Part[]>();
  private runs = new Map<string, FenceRun>();
  private falling = new Map<FenceRun, number>();
  private pending = new Map<FenceRun, number>();
  private particles?: ParticleLayer;
  private ready = false;

  constructor(scene: THREE.Scene, city: City) {
    const kit = new Kit(industrialModel), boxes = new Batch(UNIT.box(), lambert());
    const chain = kit.has('chain_bay') && kit.has('chain_post');
    // Batch splits placements by tile and detail level. Recover each part by its ground anchor.
    const anchors = new Map<string, Part[]>();
    for (const o of city.obstacles) for (const f of fenceRuns(o)) {
      const parts: Part[] = [];
      this.parts.set(f.id, parts);
      const dx = f.x1 - f.x0, dy = f.y1 - f.y0, len = f.alongX ? dx : dy;
      const at = (t: number): [number, number] => {
        const x = f.x0 + dx * (f.alongX ? t : .5), y = f.y0 + dy * (f.alongX ? .5 : t);
        anchors.set(key(x, y), parts);
        return [x, y];
      };
      const angle = f.alongX ? Math.PI / 2 : 0;
      if (f.id.startsWith('yard/')) {
        const [x, y] = at(.5);
        // Three timber rails and capped posts fall as a unit, just like a chain-link bay.
        for (const z of [.15, .48, .81]) boxes.add(x, groundAt(x,y)+z, y, dx, .27, dy, o.color);
        for (const t of [.06, .94]) {
          const [px, py] = at(t);
          boxes.add(px, groundAt(px,py), py, .19, f.h, .19, '#694a35');
        }
      } else if (chain) {
        for (const t of [.25, .75]) kit.add('chain_bay', ...at(t), angle, len / 6, f.h / 2.75);
        for (const t of [.01, .99]) kit.add('chain_post', ...at(t), angle, 1, f.h / 2.75);
      } else {
        const [x, y] = at(.5);
        boxes.add(x, groundAt(x,y), y, dx, f.h, dy, o.color);
        for (const t of [.01, .99]) {
          const [px, py] = at(t);
          boxes.add(px, groundAt(px,py), py, .14, f.h + .12, .14, '#51606a');
        }
      }
    }
    const start = scene.children.length;
    kit.build(scene);
    boxes.build(scene);
    for (const mesh of scene.children.slice(start)) {
      if (!(mesh instanceof THREE.InstancedMesh)) continue;
      if (mesh.boundingSphere) mesh.boundingSphere.radius += 4;
      for (let index = 0; index < mesh.count; index++) {
        const original = new THREE.Matrix4();
        mesh.getMatrixAt(index, original);
        anchors.get(key(original.elements[12], original.elements[14]))?.push({ mesh, index, original });
      }
    }
  }

  attach(runs: Map<string, FenceRun>, particles: ParticleLayer): void {
    this.pending.clear();
    this.falling.clear();
    this.ready = false;
    this.runs = runs;
    this.particles = particles;
  }

  sync(down: [string, number][]): void {
    const state = new Map(down);
    for (const f of this.runs.values()) {
      const dir = state.get(f.id) ?? 0;
      if (dir) this.pending.delete(f);
      else if (this.pending.has(f)) continue;
      if (!this.ready || dir !== f.down) this.set(f, dir, this.ready && !f.down);
    }
    this.ready = true;
  }

  predict(hit: FenceStrike): void {
    for (const f of hit.runs) {
      this.pending.set(f, 1);
      this.set(f, hit.direction(f), true);
    }
  }

  private set(f: FenceRun, dir: number, animate: boolean): void {
    f.down = dir;
    if (!animate || !dir) {
      this.falling.delete(f);
      this.pose(f, 1);
      return;
    }
    this.falling.set(f, 0);
    const wood = f.id.startsWith('yard/');
    for (let i = 0; i < 16; i++) {
      const x = f.x0 + Math.random() * (f.x1 - f.x0), y = f.y0 + Math.random() * (f.y1 - f.y0);
      const g = groundAt(x, y), a = Math.random() * 2 * Math.PI;
      this.particles?.spawn({ x, y, z: g + Math.random() * f.h, vx: Math.cos(a) * 3 + (f.alongX ? 0 : dir * 3),
        vy: Math.sin(a) * 3 + (f.alongX ? dir * 3 : 0), vz: 2 + Math.random() * 3, size: .16, stretch: 3,
        rot: a, max: 3, r: wood ? .57 : .46, g: wood ? .34 : .49, b: wood ? .18 : .51, a: 1, drag: 1, fall: 9, spin: 8, land: g + .03, keep: true });
    }
  }

  private pose(f: FenceRun, t: number): void {
    const x = (f.x0 + f.x1) / 2, y = (f.y0 + f.y1) / 2, a = f.down * t * Math.PI / 2;
    const turn = new THREE.Matrix4();
    if (f.alongX) turn.makeRotationX(a);
    else turn.makeRotationZ(-a);
    const base=groundAt(x,y);
    turn.multiply(new THREE.Matrix4().makeTranslation(-x, -base, -y));
    turn.premultiply(new THREE.Matrix4().makeTranslation(x, base + .1 * t, y));
    const m = new THREE.Matrix4();
    for (const { mesh, index, original } of this.parts.get(f.id) ?? []) {
      mesh.setMatrixAt(index, f.down ? m.multiplyMatrices(turn, original) : original);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  update(dt: number): void {
    for (const [f, left] of this.pending) {
      if (left > dt) this.pending.set(f, left - dt);
      else { this.pending.delete(f); this.set(f, 0, false); }
    }
    for (const [f, age] of this.falling) {
      const t = Math.min(1, (age + dt) / .48);
      this.pose(f, t * t);
      if (t === 1) this.falling.delete(f);
      else this.falling.set(f, age + dt);
    }
  }
}
