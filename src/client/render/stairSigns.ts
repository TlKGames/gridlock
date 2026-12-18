import { reliefOf } from '../../shared/world/districtRelief';
// UP and DOWN painted on a stairwell's landing at the foot of each flight (world/stairs.ts signs),
// reading up the flight with a chevron the way you walk onto it. Drawn for the stairwell you're in.
import * as THREE from 'three';
import type { City } from '../../shared/world/cityTypes';
import { FLOOR_H, groundOf, onFloor } from '../../shared/world/levels';
import { StairIndex, type Stairwell } from '../../shared/world/stairs';

/** The painted marking's size on the floor (m), and its paint for each way. */
const W = 0.95, H = 0.62;
const PAINT = { up: '#f2efe6', down: '#f0b43c' };

function texture(word: string, color: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 168;
  const g = c.getContext('2d')!;
  g.fillStyle = color;
  g.strokeStyle = color;
  // A chevron pointing up the flight, the word under it.
  g.lineWidth = 16; g.lineJoin = 'miter';
  g.beginPath(); g.moveTo(84, 78); g.lineTo(128, 34); g.lineTo(172, 78); g.stroke();
  g.font = 'bold 54px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.fillText(word, 128, 150);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export class StairSigns {
  private index: StairIndex;
  private group = new THREE.Group();
  private on: Stairwell | null = null;
  private mats: { up: THREE.MeshBasicMaterial; down: THREE.MeshBasicMaterial } | null = null;
  private plane = new THREE.PlaneGeometry(W, H).rotateX(-Math.PI / 2);

  constructor(scene: THREE.Scene, private city: City) {
    this.index = new StairIndex(city);
    scene.add(this.group);
  }

  /** Every frame: where you are over the map (x, y) and your floor f, on foot. */
  update(x: number, y: number, f: number, onFoot: boolean): void {
    const at = onFloor(x, y, f);
    const s = onFoot ? this.index.at(at.x, at.y)?.s ?? null : null;
    if (s === this.on) return;
    this.on = s;
    this.group.clear();
    if (!s) return;
    const mats = this.mats ??= {
      up: new THREE.MeshBasicMaterial({ map: texture('UP', PAINT.up), transparent: true, opacity: 0.85, depthWrite: false }),
      down: new THREE.MeshBasicMaterial({ map: texture('DOWN', PAINT.down), transparent: true, opacity: 0.85, depthWrite: false }),
    };
    for (const sign of s.signs) {
      const m = new THREE.Mesh(this.plane, sign.up ? mats.up : mats.down);
      const g = groundOf(sign.x, sign.y);
      m.position.set(g.x, s.f * FLOOR_H + 0.08 + (reliefOf(this.city)?.height(g.x,g.y)??0), g.y);
      // The texture's top toward the flight: a turn about the vertical taking -z onto (d.x, d.y).
      m.rotation.y = Math.atan2(-sign.d.x, -sign.d.y);
      this.group.add(m);
    }
  }
}
