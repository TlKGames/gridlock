// An airport's fuel farm and jet bridges (world/airportLots.ts lays them out; the airliners are
// vehicles, server systems/airliners.ts). The tanks are round in their obstacle's square. Each stand
// has a bridge on its port side: a rotunda just off the glass and a telescoping tunnel on a wheeled
// leg, run in short until an airliner's parked on the stand, then swung round and run out to its front
// door, and back when it's pushed off.
import { flightDesk } from '../../shared/sim/trainer';
import * as THREE from 'three';
import { VEHICLES } from '../../shared/packs';
import type { Airport, Stand } from '../../shared/world/airportLots';
import type { City } from '../../shared/world/cityTypes';
import { EK } from '../../shared/protocol';
import type { EntityStore } from '../net/entities';

// Positive yaw turns right (+Z when facing +X). A positive rotation
// around the fuselage lowers that wing in Three's Y-up coordinates.
export function planeBank(turnRate: number): number {
  return Math.atan(turnRate * 1.15);
}

/** The tunnel's floor and size (m), its rotunda's radius; folded, its length (m). */
const FLOOR = 2.4, TUBE_W = 2.6, TUBE_H = 2.6, ROTUNDA = 1.8, FOLDED = 7;
/** How fast it runs out (m/s) and swings (rad/s). */
const RUN = 1.6, SWING = 0.35;
/** The front door, from an airliner's middle along its length (fraction), and the cab's clearance (m). */
const DOOR = 0.345, CAB = 1.4;

const TUBE = new THREE.MeshLambertMaterial({ color: '#a9aeb3' });
const CAB_MAT = new THREE.MeshLambertMaterial({ color: '#6c7279' });
const LEG = new THREE.MeshLambertMaterial({ color: '#4b4f54' });
const box = new THREE.BoxGeometry(1, 1, 1);

/** The fuel farm's tanks: a drum, a shallow cone of a roof, a ring of rail round the top. */
export function buildFuelTanks(scene: THREE.Scene, city: City): void {
  for (const ap of city.airports ?? []) {
    const d = flightDesk(city,ap);
    if (!d) continue;
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.18,2.45,48), new THREE.MeshBasicMaterial({color:0xffb232}));
    ring.rotation.x = -Math.PI/2;
    ring.position.set(d.x,.055,d.y);
    scene.add(ring);
    const plane = new THREE.Shape();
    plane.moveTo(0,1.85);
    for (const [x,y] of [[.18,1.5],[.18,.6],[1.7,0],[1.7,-.35],[.18,-.1],[.15,-1.15],
      [.65,-1.45],[.65,-1.7],[0,-1.55],[-.65,-1.7],[-.65,-1.45],[-.15,-1.15],
      [-.18,-.1],[-1.7,-.35],[-1.7,0],[-.18,.6],[-.18,1.5]]) plane.lineTo(x,y);
    plane.closePath();
    const icon = new THREE.Mesh(new THREE.ShapeGeometry(plane),new THREE.MeshBasicMaterial({color:0xfff6d6}));
    icon.rotation.x = -Math.PI/2;
    icon.position.copy(ring.position);
    scene.add(icon);
  }
  const drum = new THREE.CylinderGeometry(1, 1, 1, 28), roof = new THREE.ConeGeometry(1, 1, 28);
  for (const o of city.obstacles) {
    if (o.kind !== 'tank') continue;
    const r = Math.min(o.rect.x1 - o.rect.x0, o.rect.y1 - o.rect.y0) / 2, cx = (o.rect.x0 + o.rect.x1) / 2, cy = (o.rect.y0 + o.rect.y1) / 2;
    const mat = new THREE.MeshLambertMaterial({ color: o.color });
    const d = new THREE.Mesh(drum, mat);
    d.scale.set(r, o.h, r); d.position.set(cx, o.h / 2, cy);
    const c = new THREE.Mesh(roof, mat);
    c.scale.set(r * 1.01, r * 0.18, r * 1.01); c.position.set(cx, o.h + r * 0.09, cy);
    const rail = new THREE.Mesh(new THREE.TorusGeometry(r * 0.98, 0.05, 4, 32), LEG);
    rail.rotation.x = Math.PI / 2; rail.position.set(cx, o.h + 1, cy);
    for (const m of [d, c]) { m.castShadow = true; m.receiveShadow = true; }
    scene.add(d, c, rail);
  }
}

const flight = new Map<number, { x: number; y: number; alt: number; p: number }>();

/** An airliner's nose-up (rad): its flight path's angle and, off the ground, the few degrees it flies
 *  nose up at; eased, so it rotates on take-off and settles onto its mains on landing. */
export function jetPitch(id: number, x: number, y: number, alt: number, dt: number): number {
  const f = flight.get(id) ?? { x, y, alt, p: 0 };
  const run = Math.hypot(x - f.x, y - f.y);
  if (run > 0.05) {
    const path = Math.atan2(alt - f.alt, run) + (alt > 0.3 ? 0.1 : 0);
    f.p += (path - f.p) * Math.min(1, dt * 2.5);
    f.x = x; f.y = y; f.alt = alt;
  }
  flight.set(id, f);
  return f.p;
}

export const forgetJet = (id: number): void => { flight.delete(id); };

interface Bridge {
  stand: Stand; pivot: THREE.Vector2; out: number; port: THREE.Vector2;
  arm: THREE.Group; tube: THREE.Mesh; cab: THREE.Mesh; leg: THREE.Mesh;
  len: number; angle: number;
}

export class JetBridges {
  private bridges: Bridge[] = [];

  constructor(scene: THREE.Scene, city: City) {
    for (const ap of city.airports ?? []) for (const st of ap.stands) this.bridges.push(this.build(scene, ap, st));
  }

  private build(scene: THREE.Scene, _ap: Airport, st: Stand): Bridge {
    const A = new THREE.Vector2(Math.cos(st.angle), Math.sin(st.angle)), port = new THREE.Vector2(Math.sin(st.angle), -Math.cos(st.angle));
    // The glass is 8 m past the nose: the rotunda 3 m off it, 9 m to the port side.
    const pivot = new THREE.Vector2(st.x, st.y).addScaledVector(A, 5).addScaledVector(port, 9);
    const fixed = new THREE.Mesh(box, TUBE);
    fixed.scale.set(3.4, TUBE_H, TUBE_W); fixed.position.set(pivot.x + A.x * 1.7, FLOOR + TUBE_H / 2, pivot.y + A.y * 1.7);
    fixed.rotation.y = -st.angle;
    const rotunda = new THREE.Mesh(new THREE.CylinderGeometry(ROTUNDA, ROTUNDA, FLOOR + TUBE_H + 0.4, 16), CAB_MAT);
    rotunda.position.set(pivot.x, (FLOOR + TUBE_H + 0.4) / 2, pivot.y);
    const arm = new THREE.Group();
    arm.position.set(pivot.x, FLOOR, pivot.y);
    const tube = new THREE.Mesh(box, TUBE), cab = new THREE.Mesh(box, CAB_MAT), leg = new THREE.Mesh(box, LEG);
    arm.add(tube, cab, leg);
    for (const m of [fixed, rotunda, tube, cab, leg]) { m.castShadow = true; m.receiveShadow = true; }
    scene.add(fixed, rotunda, arm);
    const out = Math.atan2(-A.y, -A.x);
    const b: Bridge = { stand: st, pivot, out, port, arm, tube, cab, leg, len: FOLDED, angle: out };
    this.pose(b);
    return b;
  }

  /** Each frame: run each bridge out to an airliner parked on its stand, or back in. */
  update(store: EntityStore, dt: number): void {
    if (!this.bridges.length) return;
    const parked: { x: number; y: number; a: number; len: number; w: number }[] = [];
    for (const e of store.all.values()) {
      if (e.kind !== EK.Veh) continue;
      const spec = VEHICLES[e.data[2]];
      if (spec?.movement === 'jet' && e.alt < 0.5 && Math.hypot(e.vx, e.vy) < 0.2) parked.push({ x: e.x, y: e.y, a: e.angle, len: spec.length, w: spec.width });
    }
    for (const b of this.bridges) {
      const st = b.stand;
      const p = parked.find((q) => Math.hypot(q.x - (st.x - Math.cos(st.angle) * q.len / 2), q.y - (st.y - Math.sin(st.angle) * q.len / 2)) < 2);
      let len = FOLDED, angle = b.out;
      if (p) {
        // Its door, and the cab's spot just off it.
        const dx = p.x + Math.cos(p.a) * DOOR * p.len + b.port.x * (p.w / 2 + CAB), dy = p.y + Math.sin(p.a) * DOOR * p.len + b.port.y * (p.w / 2 + CAB);
        len = Math.hypot(dx - b.pivot.x, dy - b.pivot.y); angle = Math.atan2(dy - b.pivot.y, dx - b.pivot.x);
      }
      // Swing first and then run out; run in first and then swing back.
      const da = Math.atan2(Math.sin(angle - b.angle), Math.cos(angle - b.angle));
      const swung = Math.abs(da) < 0.01;
      if (p ? !swung : b.len <= FOLDED + 0.01) b.angle += Math.sign(da) * Math.min(Math.abs(da), SWING * dt);
      if (!p || swung) b.len += Math.sign(len - b.len) * Math.min(Math.abs(len - b.len), RUN * dt);
      this.pose(b);
    }
  }

  private pose(b: Bridge): void {
    const L = Math.max(2, b.len - ROTUNDA);
    b.arm.rotation.y = -b.angle;
    b.tube.scale.set(L - 2.2, TUBE_H, TUBE_W); b.tube.position.set(ROTUNDA + (L - 2.2) / 2, TUBE_H / 2, 0);
    b.cab.scale.set(2.4, TUBE_H + 0.4, TUBE_W + 0.6); b.cab.position.set(ROTUNDA + L - 1.2, TUBE_H / 2, 0);
    b.leg.scale.set(0.7, FLOOR, TUBE_W + 0.4); b.leg.position.set(ROTUNDA + L - 3.4, -FLOOR / 2, 0);
  }
}

export function clearFlights(){ flight.clear(); }
