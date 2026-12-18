import { reliefOf } from '../../shared/world/districtRelief';
// The doors (world/doors.ts) drawn round you, swinging as world/doorState.ts says: open quickly as
// someone walks into one (away from them, including street doors), shut more slowly after,
// settling on the latch. Their sounds are recordings (audio/sound.ts door_*): the latch going as
// one opens, the leaf meeting the frame as it shuts, a locked one rattling in its frame when a
// player tries it.
import * as THREE from 'three';
import type { City } from '../../shared/world/cityTypes';
import type { Door } from '../../shared/world/doors';
import { DoorWorld } from '../../shared/world/doorState';
import { groundOf } from '../../shared/world/levels';
import { INTERIOR_PLANS } from '../../shared/packs';
import { atEyeLevel, eyeCamera } from './eyeLevel';
import type { Interiors } from './interiors';
import { streetOpening } from './hideable';
import { leaf, lookOf, paintOf } from './doorStyle';

/** Doors drawn this near you (m, on your floor); how far one swings (rad); how fast it opens and
 *  shuts (spring rates, 1/s); how long a rattle shakes it (s). */
const NEAR = 40, OPEN = Math.PI * 0.53, OPEN_RATE = 9, SHUT_RATE = 4.2, RATTLE = 0.35;
const WALL = '#e8e4da';

/** `t` how far open (0..1) and `v` how fast it's going; `side` the way it last swung. */
interface Drawn { d: Door; root: THREE.Group; leaves: THREE.Group[]; t: number; v: number; shake: number; side: number; cut: boolean }

export interface DoorSounds { play(voice: string, x: number | null, y: number | null): void }

/** Keep cached doors in scene order, but skip their parts while out of range.
 *  DoorLeaves still tracks swing and sound; the normal walk resumes on first show. */
class DoorRoot extends THREE.Group {
  override updateMatrixWorld(force?: boolean): void {
    if (this.visible) super.updateMatrixWorld(force);
  }
}

export class DoorLeaves {
  private drawn = new Map<number, Drawn>();
  // Share geometry across matching doors for the lifetime of this city.
  private templates = new Map<string, THREE.Group>();
  private seen = new Set<number>();
  private lastRattle = -9;

  constructor(private scene: THREE.Scene, private city: City, private doors: DoorWorld, private sound: DoorSounds, private interiors: Pick<Interiors, 'preview'>) {}

  private build(d: Door): Drawn {
    const i = this.city.interiors[d.k], look = lookOf(d, i);
    const paint = paintOf(INTERIOR_PLANS[i.layout]?.wall ?? WALL);
    const root = new DoorRoot(), leaves: THREE.Group[] = [];
    const g = groundOf(d.x, d.y);
    const r=this.city.buildings[i.building]?.rect??i.room;
    const base=reliefOf(this.city)?.height((r.x0+r.x1)/2,(r.y0+r.y1)/2)??0;
    root.position.set(g.x, base+d.z, g.y);
    if (d.sliding) {
      // Slide on a track outside the cladding, clear of both jambs.
      const place = i.place;
      root.position.x += d.uy * Math.sign(place.x-d.x) * .26;
      root.position.z += d.ux * Math.sign(place.y-d.y) * .26;
    }
    const w = d.leaves === 2 ? d.half : d.half * 2;
    const key = [look, w, d.h, look === 'panel' ? paint : ''].join('/');
    let template = this.templates.get(key);
    if (!template) {
      template = leaf(look, w, d.h, paint);
      this.templates.set(key, template);
    }
    for (let k = 0; k < d.leaves; k++) {
      const pivot = new THREE.Group();
      // Hinged at the doorway's ends: the first at -u, the second (a pair) at +u.
      const s = k === 0 ? -1 : 1;
      pivot.position.set(d.ux * d.half * s, 0, d.uy * d.half * s);
      pivot.add(template.clone());
      root.add(pivot);
      leaves.push(pivot);
    }
    this.scene.add(root);
    const out: Drawn = { d, root, leaves, t: this.doors.swing[d.id] ? 1 : 0, v: 0, shake: 0, side: 1, cut: false };
    out.side = this.way(out) || 1;
    this.pose(out);
    return out;
  }

  /** Leaves at the door's openness (0 shut, 1 open), the way it swung. */
  private pose(o: Drawn): void {
    const { d } = o, s = o.side;
    const a = o.t * OPEN + Math.sin(o.shake * 70) * o.shake * 0.08;
    o.leaves.forEach((p, k) => {
      // Shut, the leaf runs from its hinge along the wall toward the middle; open, out along n.
      const along = k === 0 ? 1 : -1, c = Math.cos(a), sn = Math.sin(a) * s;
      const dx = d.ux * along * c - d.uy * sn, dy = d.uy * along * c + d.ux * sn;
      if (d.sliding) {
        const offset = -along * (d.half + (d.half+.06)*Math.min(1,Math.abs(o.t)));
        p.position.set(d.ux*offset,0,d.uy*offset);
        p.rotation.y = -Math.atan2(d.uy*along,d.ux*along);
        return;
      }
      p.rotation.y = -Math.atan2(dy, dx);
    });
  }

  /** Every frame: where you are (on your floor's strip) and the frame's time step. */
  update(dt: number, x: number, y: number, clock: number): void {
    this.doors.clock = clock;
    this.seen.clear();
    const show = (d: Door) => {
      this.seen.add(d.id);
      let o = this.drawn.get(d.id);
      if (!o) { o = this.build(d); this.drawn.set(d.id, o); }
      o.root.visible = true;
      this.step(o, dt);
      if (d.street || d.rear) this.opening(o, atEyeLevel() && o.t !== 0);
    };
    this.doors.near(x, y, NEAR, show);
    const ground = groundOf(x,y);
    const lens = atEyeLevel() ? eyeCamera()?.position : undefined;
    // A distant chase camera can expose a doorway beyond the player's draw radius.
    if (lens && (ground.f || Math.abs(lens.x-ground.x)>4 || Math.abs(lens.z-y)>4)) {
      this.doors.near(lens.x,lens.z,NEAR,d=>{
        if ((d.street || d.rear) && !this.seen.has(d.id)) show(d);
      });
    }
    for (const [id, o] of this.drawn) {
      if (this.seen.has(id)) continue;
      if (o.cut) this.opening(o, false);
      o.root.visible = false;
      // Off out of sight it just takes up the state it's in.
      o.t = this.doors.swing[id] ? 1 : 0; o.v = 0;
      if (this.doors.swing[id]) o.side = this.way(o);
    }
    // A player walked into a locked door (world/doorState.ts): it rattles in its frame.
    const r = this.doors.rattled;
    if (r >= 0) {
      this.doors.rattled = -1;
      const o = this.drawn.get(r);
      if (clock - this.lastRattle > 0.7) {
        this.lastRattle = clock;
        if (o) o.shake = RATTLE;
        this.sound.play('door_rattle', this.doors.list[r].x, this.doors.list[r].y);
      }
    }
  }

  /** Keep the facade open through the closing swing, until the leaf seats in the frame. */
  private opening(o: Drawn, on: boolean): void {
    if (o.cut === on) return;
    o.cut = on;
    const k = o.d.k;
    if (o.d.rear || streetOpening(this.city.interiors[k].building, o.d, on)) {
      const other = !on && [...this.drawn.values()].some(p => p.d.k === k && p.cut);
      this.interiors.preview(k, on || other);
    }
  }

  barnPrompt(x:number,y:number,angle:number): string | null {
    let prompt = null;
    this.doors.near(x,y,2.5,d=>{
      if (!d.sliding) return;
      const {along,across} = DoorWorld.local(d,x,y);
      if (Math.hypot(Math.max(0,Math.abs(along)-d.half),across)<1.5 &&
          (d.x-x)*Math.cos(angle)+(d.y-y)*Math.sin(angle)>-.2)
        prompt = this.doors.swing[d.id] ? 'Close barn doors' : 'Open barn doors';
    });
    return prompt;
  }

  /** Whether you're facing a shut door (the action key opens it, or rattles it, before talking to a
   *  passer-by). An open one gives way: someone standing in it holds it open, so there's nothing for
   *  the key to do but talk to them. */
  facing(x: number, y: number, angle: number): boolean {
    const fx = Math.cos(angle), fy = Math.sin(angle);
    let at = false;
    this.doors.near(x, y, 2, (d) => {
      const { along, across } = DoorWorld.local(d, x, y);
      if (!this.doors.swing[d.id] && Math.abs(along) < d.half + 0.3 && Math.abs(across) < 1.5 && (d.x - x) * fx + (d.y - y) * fy > 0) at = true;
    });
    return at;
  }

  /** The action key at a door you can't open: it rattles (the server leaves it shut). */
  tryLocked(x: number, y: number, angle: number): boolean {
    const fx = Math.cos(angle), fy = Math.sin(angle);
    let hit = -1;
    this.doors.near(x, y, 2, (d) => {
      const { along, across } = DoorWorld.local(d, x, y);
      if (d.locked && !this.doors.swing[d.id] && Math.abs(along) < d.half + 0.3 && Math.abs(across) < 1.5 && (d.x - x) * fx + (d.y - y) * fy > 0) hit = d.id;
    });
    if (hit >= 0) this.doors.rattled = hit;
    return hit >= 0;
  }

  // Both leaves follow the same signed push broadcast to every observer.
  private way(o: Drawn): number {
    return this.doors.swing[o.d.id];
  }

  private step(o: Drawn, dt: number): void {
    const swing = this.way(o), open = swing !== 0, target = open ? 1 : 0, was = o.t;
    if (open && was === 0) this.sound.play('door_open', o.d.x, o.d.y);
    // Swung back the other way before it had shut: it goes through shut to the other side.
    if (open && !o.d.sliding && swing !== o.side) { o.t = -o.t; o.v = -o.v; o.side = swing; }
    // A spring toward where it's going: briskly open, slower shut, a little bounce on the stop.
    const k = o.d.sliding ? 5 : open ? OPEN_RATE : SHUT_RATE;
    o.v += (k * k * (target - o.t) - 2 * 0.7 * k * o.v) * dt;
    o.t += o.v * dt;
    if (!open && o.t <= 0) {
      if (was > 0.02) this.sound.play('door_shut', o.d.x, o.d.y);
      o.t = 0; o.v = 0;
    }
    o.t = Math.min(1.04, o.t);
    o.shake = Math.max(0, o.shake - dt);
    this.pose(o);
  }
}
