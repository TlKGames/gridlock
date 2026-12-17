import * as THREE from 'three';
import { inReach, type OpticsOp, type Tripod } from '../../shared/optics';
import { ITEMS, itemIndex, UNIVERSE } from '../../shared/packs';
import { heightAt } from '../../shared/world/ways';
import { sidereal, type Direction } from '../../shared/nightSky';
import type { Stage } from '../render/scene';
import { OpticDetail } from '../render/opticDetail';
import type { Input } from './input';

type Target = { name: string; direction: Direction };
const spec = (s: Tripod) => ITEMS[itemIndex(s.item)];
const deg = Math.PI / 180;
const clamp = THREE.MathUtils.clamp;
const faint = [['Andromeda', 0.712, 41.27], ['Orion Nebula', 5.588, -5.39], ['Mizar & Alcor', 13.398, 54.93]] as const;

export function targets(stage: Stage): Target[] {
  const sky = stage.stars.bodies;
  if (!sky) return [];
  const lst = sidereal(stage.stars.yearT, stage.lighting.hour), lat = UNIVERSE.sky.latitude * deg;
  return [{ name: 'Moon', direction: sky.moon.direction }, ...sky.planets, ...faint.map(([name, ra, dec]) => {
    const a = lst - ra * 15 * deg, u = Math.cos(dec * deg) * Math.cos(a), v = Math.sin(dec * deg);
    return { name, direction: { x: -Math.cos(dec * deg) * Math.sin(a), y: u * Math.cos(lat) + v * Math.sin(lat),
      z: u * Math.sin(lat) - v * Math.cos(lat) } };
  })];
}

function tripod(s: Tripod) {
  const root = new THREE.Group(), optic = spec(s).optic!;
  const tube = (r: number, h: number, color: string, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 16), new THREE.MeshStandardMaterial({ color }));
    m.position.set(x, y, z); root.add(m); return m;
  };
  const radius = optic.aperture / 1600, length = optic.aperture < 60 ? 0.24 : 0.78;
  if (optic.aperture === 200) {
    tube(0.34, 0.12, '#423934', 0, 0.07, 0);
    tube(0.18, 1.14, '#af764c', 0, 0.68, 0);
  } else for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3;
    const leg = tube(0.026, 1.34, '#4c5561', 0.19 * Math.cos(a), 0.65, 0.19 * Math.sin(a));
    leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-0.38 * Math.cos(a), 1.28, -0.38 * Math.sin(a)).normalize());
  }
  tube(0.08, 0.14, '#353942', 0, 1.32, 0);
  for (const z of optic.aperture < 60 ? [-0.04, 0.04] : [0]) {
    tube(radius, length, optic.tracking ? '#4387ac' : '#e8e1c4', 0, 1.43, z).rotation.z = -1.21;
    tube(radius + 0.009, 0.05, '#1d2d41', length * 0.47, 1.43 + length * 0.177, z).rotation.z = -1.21;
    tube(0.023, 0.1, '#292832', -length * 0.49, 1.43 - length * 0.18, z).rotation.z = -1.21;
  }
  root.position.set(s.x, heightAt(s.x, s.y) + s.alt, s.y);
  root.rotation.y = -s.angle;
  return root;
}

export class Telescope {
  private detail: OpticDetail;
  private models = new Map<number, THREE.Group>();
  mine?: Tripod;
  near = false;
  active = false;
  private panel = document.createElement('div');
  private info = document.createElement('div');
  private hint = document.createElement('div');
  private saved = new THREE.PerspectiveCamera();
  private borrowed = false;
  private keys = new Set<string>();
  private yaw = 0;
  private pitch = 0;
  private power = 0;
  private tracking = '';
  private last = -1;
  private dir = new THREE.Vector3();
  private events?: AbortController;

  constructor(private stage: Stage, private input: Input, private send: (m: OpticsOp) => void) {
    this.detail = new OpticDetail(stage.scene);
    this.panel.style.cssText = 'position:fixed;inset:0;z-index:1500;background:radial-gradient(circle closest-side,transparent 85%,#02060b82 93%,#030608 97%);cursor:crosshair;color:#b5eadf;font:600 14px/1.6 monospace;text-align:center;user-select:none';
    this.info.style.cssText = 'position:absolute;top:2%;left:50%;transform:translateX(-50%);background:#07141cea;border-radius:8px;padding:6px 16px;white-space:pre';
    this.hint.style.cssText = 'position:absolute;bottom:2%;width:100%;text-shadow:0 1px 3px black';
    this.panel.append(this.info, this.hint);
  }

  set(list: Tripod[]) {
    const mine = list.find(s => s.mine);
    if (mine?.id !== this.mine?.id) { this.close(); this.near = false; }
    this.mine = mine;
    for (const [id, obj] of this.models) if (!list.some(s => s.id === id)) {
      obj.removeFromParent();
      obj.traverse(m => { if (m instanceof THREE.Mesh) { m.geometry.dispose(); m.material.dispose(); } });
      this.models.delete(id);
    }
    for (const s of list) if (!this.models.has(s.id) && spec(s)?.optic) {
      const obj = tripod(s);
      this.models.set(s.id, obj);
      this.stage.scene.add(obj);
    }
  }

  open() {
    const s = this.mine;
    if (!this.near || !s || this.active || !this.input.enabled) return;
    this.input.enabled = false;
    this.active = true;
    this.yaw = s.angle; this.pitch = 0.1; this.power = 0; this.tracking = '';
    this.models.get(s.id)!.visible = false;
    const optic = spec(s).optic!;
    this.hint.textContent = 'Drag or arrows · Wheel to zoom' + (optic.tracking ? ' · T to track next target' : '') + ' · P pack · Esc exit';
    document.body.append(this.panel);
    this.events = new AbortController();
    const options = { capture: true, signal: this.events.signal };
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      e.stopImmediatePropagation(); e.preventDefault();
      if (e.type === 'keyup') { this.keys.delete(e.code); return; }
      this.keys.add(e.code);
      if (e.repeat) return;
      if (e.code === 'Escape' || e.code === 'KeyE' || e.code === 'KeyF') this.close();
      if (e.code === 'KeyP') { this.close(); this.send({ t: 'optic', op: 'pack', id: s.id }); }
      if (e.code === 'KeyT' && optic.tracking) {
        const up = targets(this.stage).filter(t => t.direction.y > 0.04);
        this.tracking = up[(up.findIndex(t => t.name === this.tracking) + 1) % up.length]?.name ?? '';
      }
      if (e.code === 'Equal' || e.code === 'Minus') this.zoom(e.code === 'Equal' ? 1 : -1);
    };
    window.addEventListener('keydown', key, options);
    window.addEventListener('keyup', key, options);
    window.addEventListener('blur', () => this.close(), options);
    this.panel.addEventListener('wheel', e => { e.preventDefault(); this.zoom(-Math.sign(e.deltaY)); }, { ...options, passive: false });
    this.panel.addEventListener('mousemove', e => {
      if (e.buttons & 1) this.turn(-e.movementX * 0.003, e.movementY * 0.003);
    }, options);
  }

  private zoom(step: number) {
    this.power = clamp(this.power + step, 0, spec(this.mine!).optic!.powers.length - 1);
  }
  private turn(x: number, y: number) {
    if (!x && !y) return;
    this.tracking = '';
    const zoom = spec(this.mine!).optic!.powers[this.power];
    this.yaw += x / zoom;
    this.pitch = clamp(this.pitch + y / zoom, -1.54, 1.54);
  }

  update(at: { x: number; y: number; alt: number } | null, dt: number, grey: number) {
    const s = this.mine;
    this.near = !!s && !!at && inReach(s, at);
    if (!this.active) return;
    if (!s || !this.near) { this.close(); return; }
    const { camera, stars } = this.stage, item = spec(s), optic = item.optic!, zoom = optic.powers[this.power];
    const axis = (a: string, b: string) => Number(this.keys.has(a)) - Number(this.keys.has(b));
    this.turn(axis('ArrowRight', 'ArrowLeft') * dt * 1.6, axis('ArrowUp', 'ArrowDown') * dt * 1.6);
    const all = targets(this.stage), target = all.find(t => t.name === this.tracking);
    if (target && target.direction.y > 0) {
      const d = target.direction;
      this.yaw = Math.atan2(d.z, d.x);
      this.pitch = Math.asin(d.y);
    } else this.tracking = '';
    this.saved.copy(camera); this.borrowed = true;
    this.dir.set(Math.cos(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.sin(this.yaw) * Math.cos(this.pitch));
    camera.position.set(s.x, heightAt(s.x, s.y) + s.alt + 1.43, s.y);
    camera.up.set(0, 1, 0);
    camera.lookAt(this.dir.clone().add(camera.position));
    camera.near = 0.15; camera.zoom = zoom;
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    this.detail.update(camera, all, this.dir, optic.aperture, stars.limit, this.stage.lighting.night, grey);
    stars.aperture = optic.aperture;
    const hit = all.find(t => t.direction.y > 0 && this.dir.dot(t.direction) > Math.cos(0.12 / zoom));
    const region = stars.limit < 3.5 ? 'CITY GLOW' : stars.limit > 4.2 ? 'DARK SKY' : 'SUBURBS';
    const title = this.tracking ? 'Tracking ' + this.tracking : hit?.name ?? (this.pitch < 0.08 ? 'Street view' : 'Manual');
    this.info.textContent = item.name + '   ' + zoom + '×   ' + optic.aperture + ' mm\n' + title + '   ' + (grey > 0.65 ? 'OVERCAST' : region) +
      '   AZ ' + Math.round((this.yaw / deg % 360 + 450) % 360) + '°   ALT ' + Math.round(this.pitch / deg) + '°';
    const now = performance.now();
    if (now - this.last > 350) {
      this.send({ t: 'optic', op: 'look', id: s.id, yaw: this.yaw, pitch: this.pitch });
      this.last = now;
    }
  }

  restore() {
    if (!this.borrowed) return;
    this.detail.hide();
    this.stage.camera.copy(this.saved);
    this.stage.stars.aperture = undefined;
    this.borrowed = false;
  }

  close() {
    this.restore();
    if (!this.active) return;
    this.active = false;
    this.events?.abort(); this.keys.clear(); this.panel.remove();
    if (this.mine) this.models.get(this.mine.id)!.visible = true;
    this.input.release(); this.input.enabled = true;
  }
  dispose() { this.close(); this.set([]); this.detail.dispose(); }
}
