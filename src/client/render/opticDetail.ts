import * as THREE from 'three';
import type { Direction } from '../../shared/nightSky';

// Small sky billboards, depth tested like the stars. Their angular sizes are
// exaggerated for legibility at the game's eyepiece powers.
function plate(name: string) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const c = canvas.getContext('2d')!;
  c.translate(256, 256);
  const dot = (x: number, y: number, r: number, color: string) => {
    c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  };
  if (name === 'Andromeda' || name === 'Orion Nebula') {
    c.rotate(-0.6);
    const galaxy = name === 'Andromeda';
    if (galaxy) c.scale(1, 0.35);
    const glow = c.createRadialGradient(0, 0, 0, 0, 0, 240);
    glow.addColorStop(0, galaxy ? '#fff5d1' : '#acffe7');
    glow.addColorStop(0.18, galaxy ? '#d2ceab77' : '#68b9af99');
    glow.addColorStop(1, '#577fa200');
    c.fillStyle = glow; c.fillRect(-245, -245, 490, 490);
    if (galaxy) {
      c.strokeStyle = '#180f1966'; c.lineWidth = 9;
      c.beginPath(); c.ellipse(0, 0, 174, 104, 0, 0.3, 2.6); c.stroke();
    } else {
      for (let i = 0; i < 100; i++) dot(130 * Math.sin(i * 73), 140 * Math.sin(i * 47), 4 + i % 19, '#e8a3c117');
      for (const [x, y] of [[-8,-6],[9,-7],[4,9],[-7,7]]) dot(x,y,3,'white');
    }
  } else if (name === 'Mizar & Alcor') {
    dot(0, 0, 12, '#f3f7ff'); dot(18, -10, 6, '#badbff');
  } else {
    const saturn = name === 'Saturn', jupiter = name === 'Jupiter';
    const r = saturn ? 58 : jupiter ? 42 : 44;
    c.rotate(-0.23);
    const ring = (a: number) => {
      for (const [radius, width] of [[107, 22], [126, 5]]) {
        c.beginPath(); c.ellipse(0, 0, radius, radius * 0.32, 0, a, a + Math.PI);
        c.strokeStyle = '#d7bd8c'; c.lineWidth = width; c.stroke();
      }
    };
    if (saturn) ring(Math.PI);
    dot(0, 0, r, name === 'Mars' ? '#e07f51' : name === 'Mercury' ? '#c5bfb5' : '#ffebc1');
    c.save(); c.clip();
    if (jupiter || saturn) {
      for (const y of [-31, -14, 13, 27]) {
        c.fillStyle = saturn ? '#d6b685' : '#b57250';
        c.fillRect(-60, y, 120, y === 13 ? 9 : 5);
      }
      if (jupiter) dot(12, 17, 6, '#af4f34');
    }
    const shade = c.createLinearGradient(-r, 0, r, 0);
    shade.addColorStop(0, '#00000070'); shade.addColorStop(0.37, '#ffffff22'); shade.addColorStop(1, '#100a1dc0');
    c.fillStyle = shade; c.fillRect(-r, -r, 2*r, 2*r); c.restore();
    if (saturn) ring(0);
    if (jupiter) for (const x of [-218, -94, 116, 188]) dot(x, 0, 4, '#fff0d2');
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, fog: false, depthWrite: false, toneMapped: false }));
  sprite.renderOrder = -7;
  return sprite;
}

export class OpticDetail {
  private art = new Map<string, THREE.Sprite>();
  constructor(private scene: THREE.Scene) {}
  update(camera: THREE.PerspectiveCamera, all: {name: string; direction: Direction}[], aim: THREE.Vector3,
    aperture: number, limit: number, night: number, grey: number) {
    this.hide();
    if (grey >= 0.47 || night <= 0.32) return;
    for (const { name, direction: d } of all) {
      if (name === 'Moon' || d.y < 0.025 || aim.dot(d) < Math.cos(1 / camera.zoom + 0.05)) continue;
      const deep = name === 'Orion Nebula' || name === 'Andromeda', pair = name === 'Mizar & Alcor';
      const reach = THREE.MathUtils.clamp((limit - 3) * 0.5 + aperture / 180 - 0.45, 0, 1);
      if ((deep && reach < 0.12) || (pair && aperture < 80) || (!deep && !pair && camera.zoom < 9)) continue;
      let sprite = this.art.get(name);
      if (!sprite) { sprite = plate(name); this.art.set(name, sprite); this.scene.add(sprite); }
      sprite.visible = true;
      sprite.position.copy(d).multiplyScalar(895).add(camera.position);
      const size = deep ? 26 : pair ? 11 : name === 'Jupiter' ? 9 : 5;
      sprite.scale.setScalar(size);
      sprite.material.opacity = (deep ? reach : 1) * THREE.MathUtils.smoothstep(night, 0.32, 0.95)
        * (1 - THREE.MathUtils.smoothstep(grey, 0, 0.47)) * THREE.MathUtils.smoothstep(d.y, 0.025, 0.21);
    }
  }
  hide() { for (const sprite of this.art.values()) sprite.visible = false; }
  dispose() {
    for (const s of this.art.values()) { s.removeFromParent(); s.material.map?.dispose(); s.material.dispose(); }
    this.art.clear();
  }
}
