// Yard hedges (shared/world/hedges.ts), each length drawn as its own clipped box among the street
// props' tile batches (render/tileBatches.ts), so it can be flattened. Whoever pushes through one
// shakes it and knocks leaves off; a car breaking through flattens a length to a stubble of broken
// twigs, in a burst of leaves. The server says how flattened each is; your own car's break shows at
// once (game/predict.ts), and the server confirms it. Flattened lengths grow back over the days.
import * as THREE from 'three';
import { VEHICLES } from '../../shared/packs';
import { EK } from '../../shared/protocol';
import { PED_RADIUS } from '../../shared/sim/physics';
import { STUBBLE, type Hedges } from '../../shared/world/hedges';
import { groundAt } from '../../shared/world/terrain';
import type { EntityStore } from '../net/entities';
import { hedgeGeo, hedgeMaterial, seasonalHedgeLeafRGB } from './hedgeLook';
import type { ParticleLayer } from './particles';
import type { BatchSlot, TileBatches } from './tileBatches';

const GREEN = new THREE.Color('#537e37'), TWIGS = new THREE.Color('#6e6038');
/** A shaken length rocks this far (rad) at most, this many times a second, settling in SETTLE s. */
const ROCK = 0.1, ROCK_HZ = 2.6, SETTLE = 0.9;
/** Leaves a second knocked off by someone pushing through, and in a break. */
const LEAF_RATE = 6, BURST = 34;
/** How long your own car's break holds before the server has said so (ms). */
const MINE_MS = 1500;
/** Shaking is looked for this far outside the view (m). */
const MARGIN = 6;

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export class HedgeView {
  private slots: BatchSlot[] = [];
  /** Lengths rocking: how long since they were last pushed (s). */
  private shaken = new Map<number, number>();
  /** Flattened by your own car, before the server said so: when (ms). */
  private mine = new Map<number, number>();
  /** Lengths the server has as flattened at all. */
  private known = new Map<number,number>();
  private m = new THREE.Matrix4();
  private r = new THREE.Matrix4();
  private ry = new THREE.Matrix4().makeRotationY(Math.PI / 2);
  private c = new THREE.Color();
  private clock = 0;

  /** A length was broken through (`mine`: by your own car, at once); someone's pushing through at (x, y). */
  onBreak: (x: number, y: number, mine: boolean) => void = () => {};
  onRustle: (x: number, y: number) => void = () => {};

  /** Asks `batches` for a place for each length; call before they're built. */
  constructor(public hedges: Hedges, batches: TileBatches, private leaves: ParticleLayer | null = null) {
    const geo = hedgeGeo(), mat = hedgeMaterial();
    hedges.list.forEach((h, i) => { this.slots[i] = batches.add((h.x0 + h.x1) / 2, (h.y0 + h.y1) / 2, 'solid', geo, mat); });
    batches.afterBuild(() => { for (let i = 0; i < this.slots.length; i++) this.place(i); });
  }

  /** Where the leaves fly (the effects' particles), once they're made, and the hedges the game's
   *  collision world holds (the same lengths, built later: world/collision.ts), so what's flattened
   *  there is what's drawn. */
  attach(layer: ParticleLayer, hedges: Hedges): void {
    this.leaves = layer;
    hedges.flat.set(this.hedges.flat);
    this.hedges = hedges;
  }

  /** Your own car broke through it (game/predict.ts): flattened now, ahead of the server. */
  broke(i: number): void {
    if (!this.mine.has(i) && !this.known.has(i)) { const h = this.hedges.list[i]; this.burst(i); this.onBreak((h.x0 + h.x1) / 2, (h.y0 + h.y1) / 2, true); }
    this.mine.set(i, performance.now());
    this.hedges.flat[i] = 1;
    this.place(i);
  }

  /** The server's list of flattened lengths (index, twentieths). A fresh break bursts. */
  setFlat(list: [number, number][], steps: number): void {
    const flat = this.hedges.flat, now = performance.now(), touched = new Set([...this.known.keys(),...this.mine.keys()]);
    const was = new Map([...touched].map((i) => [i, flat[i]]));
    for (const i of touched) flat[i] = 0;
    this.known.clear();
    for (const [i, s] of list) { flat[i] = s / steps; this.known.set(i,flat[i]); touched.add(i); }
    for (const [i, t] of this.mine) {
      if (now - t > MINE_MS || flat[i] >= 1) { this.mine.delete(i); continue; }
      flat[i] = 1;
    }
    for (const i of touched) {
      if (flat[i] - (was.get(i) ?? 0) >= 0.5 && !this.mine.has(i) && this.synced) {
        const h = this.hedges.list[i];
        this.burst(i);
        this.onBreak((h.x0 + h.x1) / 2, (h.y0 + h.y1) / 2, false);
      }
      this.place(i);
    }
    this.synced = true;
  }
  private synced = false;

  /** Every frame: lengths someone's pushing through rock and shed leaves; rocking ones settle. */
  update(dt: number, store: EntityStore, view: { x0: number; y0: number; x1: number; y1: number }): void {
    this.clock += dt;
    if (this.mine.size) {
      const now=performance.now();
      for (const [i,t] of this.mine) if (now-t>MINE_MS) {
        this.mine.delete(i);
        this.hedges.flat[i]=this.known.get(i)??0;
        this.place(i);
      }
    }
    for (const [i, t] of this.shaken) {
      if (t + dt > SETTLE) this.shaken.delete(i); else this.shaken.set(i, t + dt);
      this.place(i);
    }
    for (const e of store.all.values()) {
      const ped = e.kind === EK.Ped && !e.data[8], veh = e.kind === EK.Veh;
      if ((!ped && !veh) || e.x < view.x0 - MARGIN || e.x > view.x1 + MARGIN || e.y < view.y0 - MARGIN || e.y > view.y1 + MARGIN) continue;
      const speed = Math.hypot(e.vx, e.vy);
      if (speed < 0.3 || e.alt > 1) continue;
      const spec = veh ? VEHICLES[e.data[2]] : undefined;
      const r = spec ? Math.max(spec.length, spec.width) / 2 : PED_RADIUS;
      let inside = false;
      this.hedges.near(e.x - r, e.y - r, e.x + r, e.y + r, (i) => {
        const h = this.hedges.list[i];
        // A walker: their circle in it. A vehicle: near enough by its longer half (they're boxy).
        if (ped && (e.x - Math.max(h.x0, Math.min(e.x, h.x1))) ** 2 + (e.y - Math.max(h.y0, Math.min(e.y, h.y1))) ** 2 >= r * r) return;
        inside = true;
        if (!this.shaken.has(i)) this.place(i);
        this.shaken.set(i, 0);
        if (Math.random() < LEAF_RATE * dt * Math.min(2, speed / 2)) this.leaf(e.x, e.y, h.h, e.vx, e.vy);
      });
      if (inside) this.onRustle(e.x, e.y);
    }
  }

  /** A length as it stands: shorter and browner the more it's flattened, rocking if shaken. */
  private place(i: number): void {
    const h = this.hedges.list[i], f = this.hedges.flat[i], slot = this.slots[i];
    if (!slot) return;
    const tall = h.h * (1 - (1 - STUBBLE) * f);
    // Flattened, it's spread wider than it stood. Orient sculpted length along the hedge run.
    const spread = 1 + 0.5 * f;
    const len = (h.along ? h.x1 - h.x0 : h.y1 - h.y0) + 0.08;
    const thick = ((h.along ? h.y1 - h.y0 : h.x1 - h.x0) + h.jit) * spread;
    const cx = (h.x0 + h.x1) / 2, cy = (h.y0 + h.y1) / 2;
    const t = this.shaken.get(i);
    const lean = t === undefined ? 0 : ROCK * (1 - t / SETTLE) * Math.sin(this.clock * ROCK_HZ * Math.PI * 2 + i);
    // Rocking about the base, across its run (+x in the world is +x in the scene, +y is +z).
    this.m.makeScale(len, tall, thick);
    if (!h.along) this.m.premultiply(this.ry);
    if (lean !== 0) {
      if (h.along) this.r.makeRotationX(lean); else this.r.makeRotationZ(lean);
      this.m.premultiply(this.r);
    }
    this.m.setPosition(cx, groundAt(cx, cy), cy);
    slot.setMatrix(this.m);
    slot.setColor(this.c.copy(GREEN).multiplyScalar(h.shade).lerp(TWIGS, 0.65 * f));
  }

  private leaf(x: number, y: number, top: number, vx: number, vy: number): void {
    const g = groundAt(x, y), [lr, lg, lb] = seasonalHedgeLeafRGB();
    this.leaves?.spawn({ x: x + rnd(-0.4, 0.4), y: y + rnd(-0.4, 0.4), z: g + rnd(0.5, top), vx: vx * 0.3 + rnd(-1.2, 1.2), vy: vy * 0.3 + rnd(-1.2, 1.2), vz: rnd(0.5, 1.8),
      size: rnd(0.14, 0.22), max: rnd(2.5, 4), r: lr * rnd(0.85, 1.15), g: lg * rnd(0.85, 1.12), b: lb * rnd(0.85, 1.15), a: 1, drag: 2.2, fall: 3, spin: rnd(-6, 6), land: g + 0.03, keep: true });
  }

  /** A length broken through: a burst of leaves and twigs out over where it stood. */
  private burst(i: number): void {
    const h = this.hedges.list[i], [lr, lg, lb] = seasonalHedgeLeafRGB();
    for (let k = 0; k < BURST; k++) {
      const x = rnd(h.x0, h.x1), y = rnd(h.y0, h.y1), g = groundAt(x, y), a = rnd(0, Math.PI * 2), s = rnd(2, 7), twig = k % 4 === 0;
      this.leaves?.spawn({ x, y, z: g + rnd(0.3, h.h), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rnd(1.5, 4), size: twig ? rnd(0.25, 0.4) : rnd(0.22, 0.34), stretch: twig ? 3 : 1,
        rot: a, max: rnd(5, 8), r: twig ? 0.36 : lr * rnd(0.85, 1.18), g: twig ? 0.27 : lg * rnd(0.85, 1.12), b: twig ? 0.15 : lb * rnd(0.85, 1.15), a: 1, drag: 1.6, fall: 5, spin: rnd(-8, 8), land: g + 0.03, keep: true });
    }
  }
}
