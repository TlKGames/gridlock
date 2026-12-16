// Top-down chase camera: looks straight down, rises with speed, leads movement and aim. On a touch
// screen (`centered`) a vehicle stays in the middle: no lead along travel, only the zoom with speed.
import * as THREE from 'three';
import { RULES } from '../../shared/packs';
import { WORLD } from '../../shared/world/worldSpec';
import { shakeScale } from '../game/accessSettings';

// GTA2 frames ~25 x 19 m on foot at 4:3; widescreen and longer gun ranges get a bit more room.
// Driving starts at DRIVE_HEIGHT. On foot comes in as people are drawn nearer life size
// (WorldSpec.pedScale), so a person looks as big on screen as at the old larger-than-life 1.55.
const DRIVE_HEIGHT = 44;
const footHeight = () => DRIVE_HEIGHT * Math.min(1, (WORLD.pedScale ?? 1.55) / 1.55);
const FOOT_HEIGHT = DRIVE_HEIGHT;
const MAX_HEIGHT = 115;
/** Holding Aim brings the camera this much closer, at this pace (1/s), the same in and out; a fitted
 *  optic sets its own (`ChaseCamera.optic`). */
export const SCOPE_ZOOM = 0.6;
const SCOPE_RATE = 4;
/** Arriving, the camera starts this much higher (x the usual height) and settles over ARRIVE s. */
const ARRIVE = 2.2, ARRIVE_LIFT = 1.6;
/** The most the view's led along travel in a vehicle, and toward the aim on foot (of half the view). */
const LEAD_DRIVING = 0.6, LEAD_ON_FOOT = 0.35;
/** How far (m) inside the server's nearest traffic the zoomed-out screen's edge stays (a car's length
 *  and a little). */
const TRAFFIC_CLEAR = 6;

export class ChaseCamera {
  x = 1000;
  y = 1000;
  height = FOOT_HEIGHT;
  /** The height before the aim zoom (rises with speed and altitude, slowly). */
  private base = FOOT_HEIGHT;
  /** The aim zoom, eased on its own: 1 not aiming, down to SCOPE_ZOOM aiming (things on screen are
   *  1/scope times further from you than without it). */
  scope = 1;
  /** The aim zoom of the optic on the gun in your hands (shared/weaponParts.ts gunStats; 0: none). */
  optic = 0;
  /** The player's zoom (game/cameraZoom.ts): a share of the height, 1 outside the top view. */
  zoom = 1;
  private zoomNow = 1;
  private leadX = 0;
  private leadY = 0;
  /** Shake "trauma" 0..1; the visible shake is trauma² so small hits stay subtle. */
  private trauma = 0;
  private shakeT = 0;
  private ray = new THREE.Raycaster();
  private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  constructor(private cam: THREE.PerspectiveCamera) {}

  /** Seconds since you arrived (joined, respawned): the camera eases down onto you over ARRIVE. */
  private arrived = Infinity;

  arrive(): void { this.arrived = 0; }

  /** Recoil: the view jolts back against a shot you fired, `m` meters, and settles at once. */
  private kickX = 0;
  private kickY = 0;

  kick(dx: number, dy: number, m: number): void {
    m *= shakeScale();
    const l = Math.hypot(dx, dy) || 1;
    this.kickX -= (dx / l) * m;
    this.kickY -= (dy / l) * m;
  }

  addShake(trauma: number): void {
    this.trauma = Math.min(1, this.trauma + trauma * shakeScale());
  }

  /** `scoped`: Aim held, the camera closes in (quickly, and back out quickly on letting go), but
   *  never further than `scopeFloor` (the zoom that keeps the spot you're aiming at in view).
   *  `centered`: touch play, where a car led to the edge of a phone screen is hard to steer. */
  update(dt: number, tx: number, ty: number, vx: number, vy: number, alt: number, aimX: number, aimY: number, driving: boolean, scoped = false, scopeFloor = 0, centered = false, flightAlt = 0): void {
    const speed = Math.hypot(vx, vy);
    const dev = window as unknown as { __camHeight?: number; __camAt?: { x: number; y: number } }; // dev hooks
    if (dev.__camAt) { tx = dev.__camAt.x; ty = dev.__camAt.y; vx = 0; vy = 0; aimX = tx; aimY = ty; }
    const forced = dev.__camHeight;
    // GTA2: height grows with speed (about 2x at top speed), zooms out fast and creeps back in.
    const zoom = driving ? 1 + Math.min(1.2, Math.max(0, speed - 3) / 40) : 1;
    // Ease and cap the distance above a flying craft, not its world height.
    // A trainer can climb higher than MAX_HEIGHT even at normal zoom.
    const want = Math.min(MAX_HEIGHT, (driving ? DRIVE_HEIGHT : footHeight()) * zoom + (alt - flightAlt) * 0.9);
    this.base += (want - this.base) * Math.min(1, dt * (want > this.base ? 2.2 : 0.45));
    // Aiming closes in at its own steady pace, however the height is moving.
    const target = scoped ? Math.min(1, Math.max(this.optic || SCOPE_ZOOM, scopeFloor)) : 1;
    this.scope += (target - this.scope) * Math.min(1, dt * SCOPE_RATE);
    this.arrived += dt;
    const fall = 1 - THREE.MathUtils.smootherstep(this.arrived, 0, ARRIVE);
    // The player's zoom, eased (switching views it goes over in about 0.3 s, not at once), and never
    // over MAX_HEIGHT with it: past that the screen's corners see beyond what the server sends.
    // Zoomed out past the usual (the top view's High and Highest), it rises with speed only as far as
    // keeps the screen's leading edge inside where traffic is made, out of sight (or the usual height,
    // if that's higher).
    this.zoomNow += (this.zoom - this.zoomNow) * (1 - Math.exp(-dt * 10));
    const leads = driving ? (centered ? 0 : LEAD_DRIVING) : LEAD_ON_FOOT;
    let h = Math.min(MAX_HEIGHT, this.base * this.zoomNow);
    if (this.zoomNow > 1) h = Math.min(h, Math.max(this.base, this.clearOfTraffic(leads)));
    this.height = forced ?? flightAlt + h * this.scope * (1 + ARRIVE_LIFT * fall);
    const distance = Math.max(0, this.height - flightAlt);
    // Big lead along travel in vehicles (capped to part of the view); on foot, toward the aim point.
    const half = distance * Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2));
    const lead = driving && centered ? 0 : 1.1;
    let lx = driving ? vx * lead : (aimX - tx) * 0.22;
    let ly = driving ? vy * lead : (aimY - ty) * 0.22;
    const ll = Math.hypot(lx, ly), cap = half * (driving ? LEAD_DRIVING : LEAD_ON_FOOT);
    if (ll > cap) { lx *= cap / ll; ly *= cap / ll; }
    const k = Math.min(1, dt * (driving ? 2 : 4));
    this.leadX += (lx - this.leadX) * k;
    this.leadY += (ly - this.leadY) * k;
    const settle = Math.exp(-dt * 14);
    this.kickX *= settle;
    this.kickY *= settle;
    this.x = tx + this.leadX + this.kickX;
    this.y = ty + this.leadY + this.kickY;
    // Smooth shake: layered sines (not per-frame random jitter), scaled with height so it reads the
    // same at any zoom, plus a little roll and a downward punch.
    this.trauma = Math.max(0, this.trauma - dt * 1.1);
    this.shakeT += dt;
    const s = this.trauma * this.trauma;
    const t = this.shakeT;
    const amp = s * distance * 0.045;
    const sx = amp * (Math.sin(t * 37) * 0.6 + Math.sin(t * 61 + 1.3) * 0.4);
    const sy = amp * (Math.sin(t * 43 + 2.1) * 0.6 + Math.sin(t * 71 + 0.4) * 0.4);
    const roll = s * 0.06 * Math.sin(t * 29 + 0.7);
    const dip = s * distance * 0.06;
    this.cam.up.set(Math.sin(roll), 0, -Math.cos(roll));
    this.cam.position.set(this.x + sx, this.height - dip, this.y + sy);
    this.cam.lookAt(this.x + sx, 0, this.y + sy);
  }

  /** The height at which the screen's farthest edge across (the wider way), with the view led
   *  `leads` of a half screen toward it, is TRAFFIC_CLEAR m short of the nearest the server makes
   *  traffic (RULES.spawnRadius, server population.ts): it can't be seen coming in. */
  private clearOfTraffic(leads: number): number {
    const across = Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)) * (Math.max(this.cam.aspect, 1) + leads);
    return (RULES.spawnRadius[0] - TRAFFIC_CLEAR) / across;
  }

  /** Projects a screen point onto the ground plane at height h. */
  screenToWorld(px: number, py: number, h = 0): { x: number; y: number } {
    const ndc = new THREE.Vector2((px / window.innerWidth) * 2 - 1, -(py / window.innerHeight) * 2 + 1);
    this.ray.setFromCamera(ndc, this.cam);
    this.plane.constant = -h;
    const p = new THREE.Vector3();
    if (!this.ray.ray.intersectPlane(this.plane, p)) return { x: this.x, y: this.y };
    return { x: p.x, y: p.z };
  }

  /** Visible ground rectangle (with margin) for chunk streaming. */
  viewRect(margin = 40): { x0: number; y0: number; x1: number; y1: number } {
    const half = this.height * Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2));
    const hw = half * this.cam.aspect;
    return { x0: this.x - hw - margin, x1: this.x + hw + margin, y0: this.y - half - margin, y1: this.y + half + margin };
  }
}
