// Street furniture vehicles knock over (shared/world/breakables.ts, packs/streetProps.ts): drawn
// standing, or lying where it fell, the way it was hit. The server says what's down; your own car
// knocks things over at once in the prediction (game/predict.ts) and the server confirms. Lamp
// posts light the street at night while standing (`lamps`). A prop with a Blender model (packs
// `model`, art/street.py) is drawn as that, turned to face its road; the rest as their box parts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { STREET_PROPS } from '../../shared/packs';
import type { Breakables } from '../../shared/world/breakables';
import { groundAt } from '../../shared/world/terrain';
import { lambert, UNIT } from './instancing';
import { lampHeadMaterial } from './lampLight';
import { streetModel } from './models';
import { addStreetBatch } from './nearbyStreetProps';

/** How much of a street lamp's light a lamp on a wall gives (lampLight.ts `dim`). */
const WALL_LAMP_DIM = 0.15;

/** One instance of a part: a box part (`part`), or a piece of a model (`turn`: its heading, rad). */
interface Slot { mesh: THREE.InstancedMesh; index: number; part?: (typeof STREET_PROPS)[number]['parts'][number]; turn?: number }

function stopSign() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#b92121';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const angle = (i + 0.5) * Math.PI / 4;
    const x = 64 + 59 * Math.cos(angle), y = 64 + 59 * Math.sin(angle);
    if (i === 0) ctx.moveTo(x,y); else ctx.lineTo(x,y);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('STOP', 64, 65);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.CircleGeometry(0.5, 8, Math.PI / 8).translate(0, 0.5, 0);
  const back = face.clone().rotateY(Math.PI).translate(0, 0, -0.025);
  // One instanced mesh for both faces, with a plain metal reverse.
  const geometry = face.toNonIndexed(), reverse = back.toNonIndexed();
  for (const key of ['position', 'normal', 'uv']) {
    const a = geometry.getAttribute(key), b = reverse.getAttribute(key);
    geometry.setAttribute(key, new THREE.Float32BufferAttribute([...a.array, ...b.array], a.itemSize));
  }
  geometry.addGroup(0, 24, 0);
  geometry.addGroup(24, 24, 1);
  return {geometry, materials: [new THREE.MeshLambertMaterial({map}), new THREE.MeshLambertMaterial({color: '#a6a7aa'})]};
}

export class StreetPropsView {
  /** Lamp heads, for the night glows: `off` once the post is down. */
  readonly lamps: { x: number; y: number; off?: boolean; h?: number; dim?: number }[] = [];
  private slots: Slot[][] = [];
  private lampOf = new Map<number, number>();
  /** Down, from the server: prop → the way it fell. */
  private down = new Map<number, number>();
  /** Knocked by your own car, before the server has said so. */
  private mine = new Map<number, number>();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private meshes: THREE.InstancedMesh[] = [];

  constructor(scene: THREE.Scene, readonly props: Breakables) {
    // Lamp heads are their own boxes, to glow at night (lampLight.ts).
    const count = { cyl: 0, box: 0, stopFace: 0, head: 0 };
    const kind = (part: (typeof STREET_PROPS)[number]['parts'][number]) => (part.lamp && part.shape === 'box' ? 'head' : part.shape);
    const modelOf = (k: number) => { const id = STREET_PROPS[k].model; return id ? streetModel(id) : undefined; };
    const ofKind = new Map<number, number>();
    for (const p of props.list) {
      ofKind.set(p.kind, (ofKind.get(p.kind) ?? 0) + 1);
      if (!modelOf(p.kind)) for (const part of STREET_PROPS[p.kind].parts) count[kind(part)]++;
    }
    const make = (geo: THREE.BufferGeometry, n: number, material: THREE.Material | THREE.Material[] = lambert()) => {
      const mesh = new THREE.InstancedMesh(geo, material, Math.max(1, n));
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.count = n;
      this.meshes.push(mesh);
      return mesh;
    };
    const meshes = { cyl: make(UNIT.cyl(8), count.cyl), box: make(UNIT.box(), count.box), head: make(UNIT.box(), count.head, lampHeadMaterial),
      stopFace: count.stopFace ? (() => { const sign = stopSign(); return make(sign.geometry, count.stopFace, sign.materials); })() : undefined };
    const used = { cyl: 0, box: 0, stopFace: 0, head: 0 };
    // Group each model's painted pieces; its glowing lamp heads keep their own material.
    const pieces = new Map<number, THREE.InstancedMesh[]>(), usedOf = new Map<number, number>();
    const painted = new THREE.MeshLambertMaterial({ vertexColors: true });
    for (const [k, n] of ofKind) {
      const model = modelOf(k);
      if (!model) continue;
      const parts = model.parts.filter(pt => pt.role !== 'lamp');
      const meshes = model.parts.filter(pt => pt.role === 'lamp').map(pt => make(pt.geometry, n, lampHeadMaterial));
      // All painted pieces fall together. Bake their flat material colors into a single draw.
      const geos = parts.map(pt => {
        const geo = pt.geometry.clone(), colors = new Float32Array(3 * geo.attributes.position.count);
        for (let offset = 0; offset < colors.length; offset += 3) pt.color.toArray(colors, offset);
        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        return geo;
      });
      const merged = geos.length ? mergeGeometries(geos) : null;
      for (const geo of geos) geo.dispose();
      if (merged) meshes.push(make(merged, n, painted));
      else for (const pt of parts) meshes.push(make(pt.geometry, n, new THREE.MeshLambertMaterial({ color: pt.color })));
      pieces.set(k, meshes);
    }
    const col = new THREE.Color();
    props.list.forEach((p, i) => {
      const slots: Slot[] = [];
      const own = pieces.get(p.kind);
      if (own) {
        const index = usedOf.get(p.kind) ?? 0;
        usedOf.set(p.kind, index + 1);
        // Its +x out toward the road.
        for (const mesh of own) slots.push({ mesh, index, turn: Math.atan2(-p.oy, p.ox) });
      }
      for (const part of STREET_PROPS[p.kind].parts) {
        if (!own) {
          const k = kind(part), mesh = meshes[k]!, index = used[k]++;
          mesh.setColorAt(index, col.set(part.color));
          slots.push({ mesh, index, part });
        }
        if (part.lamp) {
          this.lampOf.set(i, this.lamps.length);
          // A lamp on a wall hangs lower than a street lamp's head, a dim bulb lighting a small pool.
          const h = STREET_PROPS[p.kind].onWall ? { h: part.y ?? 0, dim: WALL_LAMP_DIM } : {};
          this.lamps.push({ x: p.x + p.ox * (part.out ?? 0), y: p.y + p.oy * (part.out ?? 0), ...h });
        }
      }
      this.slots.push(slots);
      this.place(i);
    });
    for (const mesh of this.meshes) addStreetBatch(scene, mesh);
  }

  /** Something was knocked over: by your own car (`mine`, at once), or by anyone else (the server's
   *  word). The game plays the hit and jolts your car (game/propHits.ts). */
  onHit: (i: number, mine: boolean) => void = () => {};

  /** A traffic light went down (or up): its live lamp face goes with it (render/streetProps.ts). */
  onSignal: (k: number, down: boolean) => void = () => {};

  /** Down props that gush water out of the stub (packs fx 'jet': hydrants). */
  *jets(): Iterable<{ x: number; y: number }> {
    for (const i of new Set([...this.down.keys(), ...this.mine.keys()])) {
      const p = this.props.list[i];
      if (STREET_PROPS[p.kind].fx === 'jet') yield p;
    }
  }

  /** Standing (as far as this client knows)? */
  standing(i: number): boolean { return !this.down.has(i) && !this.mine.has(i); }

  /** Your own car knocked it over: it starts to fall at once, ahead of the server. */
  knock(i: number, angle: number): void {
    if (!this.down.has(i) && !this.mine.has(i)) { this.falling.set(i, 0); this.onHit(i, true); }
    this.mine.set(i, angle);
    this.place(i);
  }

  /** The server's list of what's down. Newly down ones fall (not the ones already lying there
   *  when you arrive). */
  setDown(list: [number, number][]): void {
    if (!list.length && !this.down.size && !this.mine.size) { this.synced = true; return; }
    const previous = this.down, predicted = this.mine;
    const before = new Set([...previous.keys(), ...predicted.keys()]);
    this.down = new Map(list.map(([i, a]) => [i, a / 100]));
    this.mine = new Map();
    for (const i of this.down.keys()) if (!before.has(i) && this.synced) { this.falling.set(i, 0); this.onHit(i, false); }
    for (const i of before) if (!this.down.has(i)) this.falling.delete(i);
    this.synced = true;
    for (const i of new Set([...before, ...this.down.keys()])) {
      if ((previous.get(i) ?? predicted.get(i)) !== this.down.get(i)) this.place(i);
    }
  }

  /** Every frame: props on their way down. */
  update(dt: number): void {
    if (!this.falling.size) return;
    for (const [i, t] of this.falling) {
      const done = t + dt >= this.fallTime(i) + BOUNCE;
      if (done) this.falling.delete(i); else this.falling.set(i, t + dt);
      this.place(i);
    }
  }

  /** Props falling: how long since they were hit (s). */
  private falling = new Map<number, number>();
  /** The server's first list has come (props already down then just lie there). */
  private synced = false;

  /** A tall pole takes longer to come down than a trash can (like a toppling rod, ~√height). */
  private fallTime(i: number): number {
    const h = Math.max(...STREET_PROPS[this.props.list[i].kind].parts.map((p) => (p.y ?? 0) + p.h));
    return 0.25 + 0.2 * Math.sqrt(h);
  }

  /** How far over (0 upright .. π/2 flat): speeding up as it goes, then a little bounce. */
  private tilt(i: number): number {
    const t = this.falling.get(i);
    if (t === undefined) return Math.PI / 2;
    const T = this.fallTime(i);
    if (t < T) { const u = t / T; return (Math.PI / 2) * u * u; }
    const b = (t - T) / BOUNCE;
    return Math.PI / 2 - 0.12 * Math.sin(Math.PI * b) * (1 - b);
  }

  /** Puts a prop's parts standing, or tipped over about its foot the way it was hit. */
  private place(i: number): void {
    const p = this.props.list[i];
    const fell = this.down.get(i) ?? this.mine.get(i);
    const lamp = this.lampOf.get(i);
    if (lamp !== undefined) this.lamps[lamp].off = fell !== undefined;
    if (p.signal !== undefined) this.onSignal(p.signal, fell !== undefined);
    // Tipping about the foot: turn the fall direction onto +x, tip +y over toward it, turn back.
    const pivot = this.pivot.identity();
    // On the raised sidewalk where there is one (world/pavement.ts).
    const z = groundAt(p.x, p.y);
    if (fell !== undefined) {
      const th = this.tilt(i);
      pivot.makeTranslation(p.x, z + 0.12 * Math.sin(th), p.y)
        .multiply(this.r1.makeRotationY(-fell)).multiply(this.r2.makeRotationZ(-th)).multiply(this.r3.makeRotationY(fell))
        .multiply(this.r4.makeRotationY(-this.twist(i, fell) * Math.min(1, th / (Math.PI / 2))));
    } else pivot.makeTranslation(p.x, z, p.y);
    for (const s of this.slots[i]) {
      s.mesh.instanceMatrix.needsUpdate = true;
      const { part } = s;
      if (!part) {
        this.m.compose(this.v.set(0, 0, 0), this.q.setFromAxisAngle(this.yAxis, s.turn ?? 0), this.sc.set(1, 1, 1));
        s.mesh.setMatrixAt(s.index, this.m.premultiply(pivot));
        continue;
      }
      const y = part.y ?? 0, reach = p.reach ?? 0;
      // A traffic light's arm spans its road; its head hangs at the tip.
      const out = part.span === 'arm' ? reach / 2 : part.span === 'end' ? reach - 0.3 : part.out ?? 0;
      const sx = part.w, sy = part.h, sz = part.span === 'arm' ? reach + 0.15 : part.d ?? part.w;
      // Standing: the part's own spot, its long side out over the road for an arm.
      const along = p.ox !== 0 ? [sz, sy, sx] : [sx, sy, sz];
      this.m.compose(this.v.set(p.ox * out, y, p.oy * out), this.q.identity(), this.sc.set(along[0], along[1], along[2]));
      if (part.shape === 'stopFace') {
        this.q.setFromEuler(this.signRotation.set(-0.12, Math.atan2(p.ox, p.oy), 0, 'YXZ'));
        this.m.compose(this.v.set(0, y, 0), this.q, this.sc.set(sx, sy, 1));
      }
      s.mesh.setMatrixAt(s.index, this.m.premultiply(pivot));
    }
  }

  /** A post with an arm out over the road (a lamp's, a traffic light's mast arm) turns on its foot as
   *  it goes over, so the arm lands flat beside it: toppled along the arm, the arm would end up
   *  buried in the road, or standing straight up out of it toppled away from it (rad, map angle). */
  private twist(i: number, fell: number): number {
    const p = this.props.list[i];
    if (!STREET_PROPS[p.kind].parts.some((pt) => pt.span === 'arm' || (pt.out ?? 0) > 0)) return 0;
    // The arm's way round to the nearer side square to the fall.
    let d = fell + Math.PI / 2 - Math.atan2(p.oy, p.ox);
    d = ((d % Math.PI) + Math.PI) % Math.PI;
    return d > Math.PI / 2 ? d - Math.PI : d;
  }

  private signRotation = new THREE.Euler();
  private yAxis = new THREE.Vector3(0, 1, 0);
  private pivot = new THREE.Matrix4();
  private r1 = new THREE.Matrix4();
  private r2 = new THREE.Matrix4();
  private r3 = new THREE.Matrix4();
  private r4 = new THREE.Matrix4();
  private v = new THREE.Vector3();
  private sc = new THREE.Vector3();
}

/** The little bounce when a fallen prop hits the ground (s). */
const BOUNCE = 0.22;
