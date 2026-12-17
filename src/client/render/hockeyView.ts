import * as THREE from 'three';
import { GOAL_X, POST, type Hockey } from '../../shared/hockey';
import type { City } from '../../shared/world/cityTypes';
import { groundAt } from '../../shared/world/terrain';
import { rinks } from '../../shared/world/rinks';

const colors = [0x1589ff, 0xff384b];
const teams = ['BLUE', 'RED'];

export class HockeyView {
  private root = new THREE.Group();
  private puck = new THREE.Group();
  private markers: THREE.Group[] = [];
  private board?: HTMLDivElement;
  private active = -1;
  constructor(private scene: THREE.Scene, private city: City) {}

  private build() {
    const box = new THREE.BoxGeometry(), ring = new THREE.RingGeometry(0.83, 1, 40);
    const pieces = (parent: THREE.Group, color: number) => {
      const material = new THREE.MeshBasicMaterial({ color });
      return (x: number, y: number, z: number, w: number, h: number, d: number, round = false) => {
        const part = new THREE.Mesh(round ? ring : box, material);
        part.position.set(x, y, z);
        if (round) part.rotation.x = -Math.PI / 2;
        part.scale.set(w, h, d);
        parent.add(part);
        return part;
      };
    };
    // The park ice already has lines and faceoff markings.
    colors.forEach((color, i) => {
      const side = i ? 1 : -1, x = GOAL_X * side;
      const post = pieces(this.root, color), mesh = pieces(this.root, 0x8994a6);
      for (const z of [-POST, POST]) {
        post(x, 0.66, z, 0.11, 1.32, 0.11);
        post(x + side * 0.45, 0.08, z, 0.98, 0.08, 0.08);
        mesh(x + side * 0.45, 0.68, z, 1.55, 0.06, 0.06).rotation.z = -side * 0.94;
      }
      post(x, 1.32, 0, 0.11, 0.11, POST * 2 + 0.1);
      post(x, 0.068, 0, 0.09, 0.01, POST * 2);
      for (let j = 0; j <= 12; j++) mesh(x + side * 0.45, 0.68, POST * (j / 6 - 1), 1.55, 0.022, 0.022).rotation.z = -side * 0.94;
      for (let j = 0; j <= 5; j++) mesh(x + side * 0.9 * j / 5, 1.31 - 0.245 * j, 0, 0.024, 0.024, POST * 2);
    });
    this.root.add(this.puck);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.1, 20), new THREE.MeshBasicMaterial({ color: 0x111523 }));
    this.puck.add(disc);
    pieces(this.puck, 0xffbd22)(0, -0.035, 0, 0.32, 0.32, 1, true);
    for (let i = 0; i < 6; i++) {
      const mark = new THREE.Group(), ink = pieces(mark, colors[i % 2]);
      ink(0, 0.09, 0, 0.64, 0.64, 1, true);
      ink(0.45, 0.65, 0.3, 0.055, 1.3, 0.055).rotation.z = 0.42;
      pieces(mark, 0x262739)(0.9, 0.13, 0.3, 0.45, 0.1, 0.065);
      this.markers.push(mark);
      this.scene.add(mark);
    }
    this.scene.add(this.root);
  }

  update(s: Hockey | undefined, pid: number | undefined, entities: ReadonlyMap<number, {x: number; y: number; angle: number}>) {
    if (!s || !pid) { if (this.board) this.dispose(); return; }
    if (!this.board) {
      this.board = document.createElement('div');
      this.board.style.cssText = 'position:fixed;top:8%;left:50%;transform:translateX(-50%);background:#0b162bf2;color:white;font: bold 15px/1.5 system-ui;text-align:center;padding:8px 20px;border-radius:8px;pointer-events:none;white-space:pre;z-index:5;border-inline:5px solid #46aaff;border-right-color:#ff566b';
      document.body.append(this.board);
    }
    const seat = s.players.indexOf(pid), team = teams[seat % 2];
    if (s.phase === 'queue') {
      if (this.markers.length) {
        this.root.visible = false;
        for (const mark of this.markers) mark.visible = false;
      }
      const message = '3 ON 3    •    ' + s.players.length + '/6    •    Stay near the hut to play';
      if (this.board.textContent !== message) this.board.textContent = message;
      return;
    }
    const r = rinks(this.city)[s.rink];
    if (!r) return;
    this.root.visible = true;
    if (this.active !== r.id) {
      if (!this.markers.length) this.build();
      this.active = r.id;
      this.root.position.set(r.x, groundAt(r.x, r.y), r.y);
      this.root.rotation.y = -r.angle;
    }
    const time = Math.floor(s.seconds / 60) + ':' + String(s.seconds % 60).padStart(2, '0');
    const status = s.phase === 'faceoff' ? 'FACEOFF  ' + s.countdown : s.phase === 'goal' ? (s.x > 0 ? 'BLUE' : 'RED') + ' GOAL'
      : s.phase === 'final' ? (s.score[0] === s.score[1] ? 'DRAW' : teams[Number(s.score[1] > s.score[0])] + ' WINS')
      : s.owner === pid ? 'YOUR PUCK' : s.owner ? teams[s.players.indexOf(s.owner) % 2] + ' PUCK' : 'LOOSE PUCK';
    const label = 'BLUE   ' + s.score[0] + '     ' + time + '     ' + s.score[1] + '   RED\n' + team + '   /   ' + status + '\nFire · shoot     Reload · pass or steal';
    if (this.board.textContent !== label) this.board.textContent = label;
    this.puck.position.set(s.x, 0.16, s.y);
    this.markers.forEach((mark, i) => {
      const e = entities.get(s.players[i]);
      mark.visible = !!e;
      if (!e) return;
      mark.position.set(e.x, groundAt(e.x, e.y), e.y);
      mark.rotation.y = -e.angle;
      if (s.owner === s.players[i]) {
        const dx = e.x - r.x + 0.82 * Math.cos(e.angle), dy = e.y - r.y + 0.82 * Math.sin(e.angle);
        this.puck.position.set(dx * r.ux + dy * r.uy, 0.16, dy * r.ux - dx * r.uy);
      }
    });
  }

  dispose() {
    this.board?.remove(); this.board = undefined;
    for (const obj of [this.root, ...this.markers]) {
      obj.removeFromParent();
      obj.traverse(o => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); o.material.dispose(); } });
      obj.clear();
    }
    this.puck.clear();
    this.markers = [];
    this.active = -1;
  }
}
