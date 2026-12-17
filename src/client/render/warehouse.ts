import * as THREE from 'three';
import { atLine, MOTORS, BATCH, COLS, lineFloor, ROWS, symbols, type Line } from '../../shared/warehouse';
import type { City } from '../../shared/world/cityTypes';
import { vehicleIndex } from '../../shared/packs';
import { makeVehicle } from './vehicleMesh';
import { groundAt } from '../../shared/world/terrain';

/** The same cells as the console, painted over the physical conveyor bed.
 *  Only interpolate between server positions, never predict a handoff. */
export class LineView {
  private floor;
  private group = new THREE.Group();
  private sheet?: THREE.CanvasTexture;
  private boxes: THREE.Mesh[] = [];
  private last?: Line;
  private from = new Map<number, number>();
  private start = 0;
  private docked = false;

  constructor(scene: THREE.Scene, city: City) {
    const r = this.floor = lineFloor(city);
    if (!r) return;
    const x = (r.x0 + r.x1) / 2, y = (r.y0 + r.y1) / 2;
    this.group.position.set(x, groundAt(x, y) + .565, y);
    if (r.x1 - r.x0 < r.y1 - r.y0) this.group.rotation.y = -Math.PI / 2;
    const c = document.createElement('canvas');
    c.width = COLS * 96; c.height = ROWS * 96;
    this.sheet = new THREE.CanvasTexture(c);
    this.sheet.colorSpace = THREE.SRGBColorSpace;
    const bed = new THREE.Mesh(new THREE.PlaneGeometry(COLS * 1.2, ROWS * 1.2), new THREE.MeshLambertMaterial({ map: this.sheet }));
    bed.rotation.x = -Math.PI / 2;
    this.group.add(bed);
    const carton = new THREE.BoxGeometry(.68, .49, .57);
    const tape = new THREE.BoxGeometry(.14, .5, .58);
    const paper = new THREE.MeshLambertMaterial({ color: 0xc48c51 });
    const bands = [0x40d7ad, 0x558be8].map(color => new THREE.MeshLambertMaterial({ color }));
    for (let i = 0; i < BATCH; i++) {
      const box = new THREE.Mesh(carton, paper);
      box.add(new THREE.Mesh(tape, bands[i % 2]));
      this.boxes.push(box);
      this.group.add(box);
    }
    this.group.visible = false;
    scene.add(this.group);
  }

  near(x: number, y: number) { return atLine(this.floor, x, y); }

  receive(line: Line) {
    if (!this.sheet) return;
    if (line.revision !== this.last?.revision) {
      const ctx = this.sheet.image.getContext('2d')!;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      line.cells.forEach((part, i) => {
        const x = i % COLS * 96, y = Math.floor(i / COLS) * 96;
        ctx.fillStyle = '#101922';
        ctx.fillRect(x, y, 96, 96);
        ctx.fillStyle = i === line.jam?.at ? '#b33426' : part === 'empty' ? '#26313c' : part === 'sort' || part === 'truck'
          ? '#b67318' : part === 'A' ? '#087f70' : part === 'B' ? '#295592' : '#465565';
        ctx.fillRect(x + 2, y + 2, 92, 92);
        ctx.fillStyle = '#ecf4ff';
        ctx.font = 'bold 56px sans-serif';
        ctx.fillText(symbols[part], x + 48, y + 48);
      });
      this.sheet.needsUpdate = true;
    }
    this.from.clear();
    for (const p of this.last?.parcels ?? []) if (typeof p.at === 'number') this.from.set(p.id, p.at);
    this.last = line;
    this.start = performance.now();
  }

  update(ts: number, x: number, y: number) {
    if (!this.floor || !this.last) return;
    this.group.visible = Math.hypot(x - this.group.position.x, y - this.group.position.z) < 50;
    if (!this.group.visible) return;
    if (!this.docked) {
      this.docked = true;
      for (const [model, offset, across] of [['swiftbox_truck', -9.15, 0], ['swiftbox_van', 8, -1.2], ['swiftbox_van', 8, 1.2]] as const) {
        const vehicle = makeVehicle(vehicleIndex(model), 6, false).root;
        vehicle.position.set(offset, -.565, across);
        if (offset < 0) vehicle.rotation.y = Math.PI;
        this.group.add(vehicle);
      }
    }
    const t = Math.max(0, Math.min(1, (ts - this.start) / (750 * MOTORS[this.last.motor].seconds)));
    this.last.parcels.forEach((p, i) => {
      const box = this.boxes[i];
      const previous = this.from.get(p.id);
      if (p.at === 'van' && previous !== undefined && t < 1) {
        box.visible = true;
        box.position.set(4.8 + t * 1.2, .25 + t * .4, p.lane === 'A' ? -1.2 : 1.2);
        return;
      }
      box.visible = typeof p.at === 'number';
      if (typeof p.at !== 'number') return;
      const a = previous ?? p.at;
      box.position.set(((a % COLS) * (1 - t) + (p.at % COLS) * t - 4) * 1.2, .25,
        (Math.floor(a / COLS) * (1 - t) + Math.floor(p.at / COLS) * t - 2) * 1.2);
    });
  }
}
