// Gulls over a fishing harbor (world/harbour.ts): a few dozen herring gulls, each with a perch of its
// own (on the stacks along the wharf, the bollards out on the piers, the market's and the cannery's
// roofs, the light's gallery, the wharf itself). By day they take turns going up to wheel over the
// basin and the market on the wind, gliding with now and then a few wingbeats, and come back down to
// their perch; by night they stay put. One that's perched goes up when you come close and won't come
// back while you stand there. Each client's own (scenery: not solid, nothing on the wire).
import * as THREE from 'three';
import { waterfront } from '../../shared/world/waterfront';
import { Rng } from '../../shared/rng';
import type { City } from '../../shared/world/cityTypes';
import { type Harbour, harbourPoint, PIER_L, WHARF_D, wharfStacks } from '../../shared/world/harbour';
import { premisesFronts } from '../../shared/world/premisesFront';
import { fishingModel } from './models';

interface Perch { x: number; y: number; z: number }
/** A circle they wheel round: its middle, height, radius and which way round. */
interface Gyre { x: number; y: number; z: number; r: number; dir: number }
interface Gull {
  perch: Perch; gyre: Gyre; state: 'perch' | 'fly' | 'land';
  x: number; y: number; z: number; heading: number; speed: number; vz: number; bank: number; turn: number;
  /** Until the next change of mind (s); the wingbeat's phase, how long the beating goes on (s). */
  t: number; beat: number; beating: number; fold: number;
}

/** How close you may come to a perched gull (m); their speed on the wing and landing (m/s). */
const SHY = 7, CRUISE = 8, LAND = 2.2;
/** A perched gull's body over its feet (m). */
const STAND = 0.23;

function perches(city: City, h: Harbour, rng: Rng): Perch[] {
  const out: Perch[] = [];
  const at = (t: number, d: number, z: number) => { const [x, y] = harbourPoint(h, t, d); out.push({ x, y, z }); };
  for (const s of wharfStacks(h)) if (s.pots && rng.chance(0.8)) at(s.t + (rng.chance(0.5) ? 0.42 : -0.42), s.d, 1.36);
  const across = h.shore === 'n' || h.shore === 's';
  for (const p of h.piers) {
    const tc = across ? (p.x0 + p.x1) / 2 : (p.y0 + p.y1) / 2;
    for (const d of [WHARF_D + 4.5, WHARF_D + PIER_L - 3]) if (rng.chance(0.5)) at(tc + (rng.chance(0.5) ? 1.3 : -1.3), d, 0.5);
  }
  for (let k = 0; k < 6; k++) at(rng.range(h.a + 15, h.b - 50), rng.range(3, 5), 0.06);
  for (let k = 0; k < 3; k++) { const a = rng.range(0, Math.PI * 2); out.push({ x: h.light.x + Math.cos(a), y: h.light.y + Math.sin(a), z: 7.02 }); }
  // Along the front edge of the big roofs near the water.
  for (const f of premisesFronts(city)) {
    if (f.spec.form !== 'hall' && f.spec.form !== 'shed') continue;
    const [cx, cy] = f.P((f.lo + f.hi) / 2, 0);
    if (Math.hypot(cx - (h.wharf.x0 + h.wharf.x1) / 2, cy - (h.wharf.y0 + h.wharf.y1) / 2) > 180) continue;
    for (let k = 0; k < 4; k++) { const [x, y] = f.P(rng.range(f.lo + 2, f.hi - 2), -0.4); out.push({ x, y, z: f.h + 0.02 }); }
  }
  return out;
}

export class Gulls {
  private flock: Gull[] = [];
  private gyres: Gyre[] = [];
  private meshes: { mesh: THREE.InstancedMesh; part: 'body' | 'left' | 'right' | 'legs' }[] = [];
  private o = new THREE.Object3D();
  private m = new THREE.Matrix4();
  private w = new THREE.Matrix4();
  private T = new THREE.Matrix4();
  private Ry = new THREE.Matrix4();
  private Rx = new THREE.Matrix4();
  private S = new THREE.Matrix4();

  constructor(scene: THREE.Scene, city: City) {
    const body = fishingModel('gull_body'), wing = fishingModel('gull_wing'), legs = fishingModel('gull_legs');
    if (!body || !wing || !legs || !city.harbours?.length) return;
    const rng = new Rng(4417);
    for (const h of city.harbours) {
      for (let k = 0; k < 5; k++) {
        const [x, y] = harbourPoint(h, rng.range(h.a + 20, h.b - 20), k < 4 ? rng.range(15, 45) : -25);
        this.gyres.push({ x, y, z: rng.range(10, 26), r: rng.range(14, 30), dir: rng.chance(0.5) ? 1 : -1 });
      }
      for (const p of perches(city, h, rng)) {
        this.flock.push({ perch: p, gyre: this.gyres[rng.int(0, this.gyres.length - 1)], state: 'perch', x: p.x, y: p.y, z: p.z,
          heading: rng.range(0, Math.PI * 2), speed: 0, vz: 0, bank: 0, turn: 0, t: rng.range(2, 60), beat: rng.range(0, 6), beating: 0, fold: 1 });
      }
    }
    const shore=waterfront(city),r=shore.river;
    if(r && city.edge==='sea')for(const x of [shore.lo,shore.hiX])
      this.gyres.push({x,y:(r.y0+r.y1)/2,z:12,r:18,dir:x===shore.lo?1:-1});
    const make = (parts: typeof body.parts, part: 'body' | 'left' | 'right' | 'legs') => {
      for (const p of parts) {
        const mat = new THREE.MeshLambertMaterial({ color: p.color, side: part === 'body' || part === 'legs' ? THREE.FrontSide : THREE.DoubleSide });
        const mesh = new THREE.InstancedMesh(p.geometry, mat, this.flock.length);
        mesh.castShadow = part !== 'legs';
        mesh.frustumCulled = false;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        scene.add(mesh);
        this.meshes.push({ mesh, part });
      }
    };
    make(body.parts, 'body'); make(wing.parts, 'left'); make(wing.parts, 'right'); make(legs.parts, 'legs');
  }

  /** `minutes`: the time of day; `you`: where you are, if anywhere. */
  density=1;
  update(dt: number, minutes: number, you?: { x: number; y: number }): void {
    if (!this.flock.length) return;
    for (const {mesh} of this.meshes) mesh.count=Math.round(this.flock.length*this.density);
    dt = Math.min(dt, 0.1);
    const hour = (minutes / 60) % 24, day = hour > 5.5 && hour < 20.5;
    for (const g of this.flock) {
      const near = you ? Math.hypot(g.perch.x - you.x, g.perch.y - you.y) : Infinity;
      g.t -= dt;
      if (g.state === 'perch') {
        if (near < SHY || (day && g.t < 0 && Math.random() < 0.5)) this.takeOff(g, you);
        else if (g.t < 0) { g.t = 4 + Math.random() * 30; g.heading += (Math.random() - 0.5) * 1.6; }
      } else if (g.state === 'fly' && g.t < 0) {
        if (near > SHY + 3) g.state = 'land'; else g.t = 10;
      } else if (g.state === 'land' && near < SHY) { g.state = 'fly'; g.t = 15 + Math.random() * 20; }
      if (g.state !== 'perch') this.fly(g, dt);
      g.fold += ((g.state === 'perch' ? 1 : 0) - g.fold) * Math.min(1, dt * 6);
    }
    this.draw();
  }

  private takeOff(g: Gull, you?: { x: number; y: number }): void {
    g.state = 'fly';
    g.t = 20 + Math.random() * 60;
    g.heading = you ? Math.atan2(g.y - you.y, g.x - you.x) + (Math.random() - 0.5) : g.heading;
    g.speed = 4; g.vz = 2.5; g.beating = 1.5;
    g.gyre = this.gyres[Math.floor(Math.random() * this.gyres.length)];
  }

  private fly(g: Gull, dt: number): void {
    let tx: number, ty: number, tz: number, speed = CRUISE, rate = 1.1;
    if (g.state === 'land') {
      const p = g.perch, d = Math.hypot(p.x - g.x, p.y - g.y);
      tx = p.x; ty = p.y; tz = p.z + STAND + Math.min(d * 0.35, 12);
      speed = Math.max(LAND, Math.min(CRUISE, d * 0.7)); rate = 2.6;
      if (d < 4) g.beating = Math.max(g.beating, 0.3);
      if (d < 0.5 && Math.abs(g.z - p.z - STAND) < 0.4) {
        Object.assign(g, { state: 'perch', x: p.x, y: p.y, z: p.z + STAND, speed: 0, vz: 0, bank: 0, turn: 0, t: 30 + Math.random() * 90 });
        return;
      }
    } else {
      const c = g.gyre, a = Math.atan2(g.y - c.y, g.x - c.x) + c.dir * 0.5;
      tx = c.x + Math.cos(a) * c.r; ty = c.y + Math.sin(a) * c.r; tz = c.z;
    }
    // Turn toward it, banking into the turn; climb or sink toward its height.
    let want = Math.atan2(ty - g.y, tx - g.x) - g.heading;
    want = Math.atan2(Math.sin(want), Math.cos(want));
    g.turn = Math.max(-rate, Math.min(rate, want * 2));
    g.heading += g.turn * dt;
    g.speed += (speed - g.speed) * Math.min(1, dt * 1.5);
    g.vz += (Math.max(-2.5, Math.min(2.5, (tz - g.z) * 0.6)) - g.vz) * Math.min(1, dt * 2);
    g.x += Math.cos(g.heading) * g.speed * dt;
    g.y += Math.sin(g.heading) * g.speed * dt;
    g.z = Math.max(0.3, g.z + g.vz * dt);
    g.bank += (Math.atan(g.speed * g.turn / 9.8) - g.bank) * Math.min(1, dt * 3);
    // Gliding, with a few wingbeats now and then, and whenever climbing.
    if (g.vz > 0.8) g.beating = Math.max(g.beating, 0.4);
    else if (g.beating <= 0 && Math.random() < dt * 0.12) g.beating = 1 + Math.random() * 1.5;
    g.beating -= dt;
    g.beat += dt * (g.beating > 0 ? 22 : 0);
  }

  private draw(): void {
    const { o, m, w, T, Ry, Rx, S } = this;
    this.flock.forEach((g, i) => {
      o.position.set(g.x, g.z, g.y);
      o.rotation.set(0, 0, 0);
      o.rotateY(-g.heading);
      // Nose up a little climbing, down sinking; standing, breast up and head high.
      o.rotateZ(g.fold < 0.5 ? Math.atan2(g.vz, Math.max(g.speed, 1)) * 0.6 : 0.3 * g.fold);
      o.rotateX(g.bank);
      o.scale.setScalar(1);
      o.updateMatrix();
      m.copy(o.matrix);
      const flap = g.beating > 0 ? 0.15 + Math.sin(g.beat) * 0.6 : 0.1;
      const lift = flap * (1 - g.fold), back = 1.47 * g.fold, size = 1 - 0.38 * g.fold;
      for (const { mesh, part } of this.meshes) {
        if (part === 'body') mesh.setMatrixAt(i, m);
        else if (part === 'legs') mesh.setMatrixAt(i, w.copy(m).multiply(Rx.makeRotationZ(-0.3 * g.fold)).multiply(S.makeScale(g.fold, g.fold, g.fold)));
        else {
          // A wing from its root on the back: beating about the body's line, folded back along it perched.
          const s = part === 'left' ? 1 : -1;
          w.copy(m).multiply(T.makeTranslation(0.05 * g.fold, 0.055, -0.04 * s)).multiply(Ry.makeRotationY(back * s))
            .multiply(Rx.makeRotationX(lift * s)).multiply(S.makeScale(size, size, size * s));
          mesh.setMatrixAt(i, w);
        }
      }
    });
    for (const { mesh } of this.meshes) mesh.instanceMatrix.needsUpdate = true;
  }
}
