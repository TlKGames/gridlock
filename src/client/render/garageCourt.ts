import type * as THREE from 'three';
import type { GarageBlock } from '../../shared/world/garageBlock';
import { GARAGE_CLEARANCE } from '../../shared/world/garageBlock';
import { Batch, lambert, UNIT } from './instancing';
import { eyeCamera } from './eyeLevel';

/** Roof and raised door roll out of the overhead view together on approach. */
export class GarageCourt {
  private roofs: { x: number; y: number; meshes: THREE.InstancedMesh[] }[] = [];

  constructor(scene: THREE.Scene, court: GarageBlock) {
    const trim = new Batch(UNIT.box(), lambert());
    for (const { shell: s, gate, rear } of court.homes) {
      const x = (s.x0 + s.x1) / 2, y = (s.y0 + s.y1) / 2;
      const out = Math.sign(gate.x - x);
      const roof = new Batch(UNIT.box(), lambert());
      roof.add(x, 3, y, 8.45, .15, 6.3, '#575954');
      for (let i = -5; i <= 5; i++) roof.add(x, 3.15, y + i * .55, 8.4, .045, .05, '#747771');
      roof.add(gate.x, GARAGE_CLEARANCE, y, .4, 3 - GARAGE_CLEARANCE, 6, '#ebe1cd');
      for (let i = 0; i < 4; i++) roof.add(gate.x - out * (.4 + i * .65), GARAGE_CLEARANCE, y, .62, .07, 5.4, '#c6c6c2');
      this.roofs.push({ x, y, meshes: roof.build(scene) });
      for (const edge of [s.y0, s.y1]) {
        trim.add(gate.x, 0, edge, .3, 3, .25, '#ebe1cd');
        trim.add(x, .03, edge, 8, .28, .27, '#827766');
      }
      for (const side of [-1, 1]) {
        trim.add(gate.x, 0, gate.y + side * .72, .22, 1.3, .18, '#63442c');
        trim.add(rear.x + out * .04, 0, rear.y + side * .85, .15, 2.2, .12, '#f0debd');
      }
      trim.add(rear.x + out * .04, 2.11, rear.y, .15, .13, 1.85, '#f0debd');
      // Wheel stop at the house end.
      trim.add(rear.x + out * 1.05, 0, y, .22, .14, 2, '#d7b668');
    }
    trim.build(scene);
  }

  update(x: number, y: number): void {
    const camera = eyeCamera();
    const overhead = !camera || camera.position.y > GARAGE_CLEARANCE;
    for (const g of this.roofs) {
      const inside = Math.abs(x - g.x) < 7 && Math.abs(y - g.y) < 3.5;
      for (const mesh of g.meshes) mesh.visible = !inside || !overhead;
    }
  }
}
