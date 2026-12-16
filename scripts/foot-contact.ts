// Measure the final vertices independently of the renderer's floor correction.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { GAIT_KEYS, GAITS } from '../src/shared/packs/gaits';
import { gaitPose, plantFoot } from '../src/client/render/gaitPose';
import { footPace } from '../src/shared/sim/physics';
import { DEFAULT_LOOK, PEDS, PLAYER_ARCHETYPE } from '../src/shared/packs';
import { BODY_TYPES, HEIGHTS, SHOE_STYLES } from '../src/shared/packs/wardrobe';
import { WORLD } from '../src/shared/world/worldSpec';
import { stanceDrop } from '../src/shared/sim/combatStance';
import { dressGeometry, dressOf, KNEE, piecesOf } from '../src/client/render/pedDress';
import { applyCombatPose } from '../src/client/render/crouchPose';
import { skating } from '../src/client/render/skatePose';
import { dancing } from '../src/client/render/pedPoses';
import { FLOOR } from '../src/client/render/danceMoves';
import type { PedView } from '../src/client/render/pedMesh';

const s = WORLD.pedScale ?? 1.55, point = new THREE.Vector3();
let outfits = 0, frames = 0;
for (const body of BODY_TYPES.keys()) for (const height of HEIGHTS.keys()) for (const shoes of SHOE_STYLES.keys()) {
  const dress = dressOf(0, PLAYER_ARCHETYPE, null, { ...DEFAULT_LOOK, body, height, shoes });
  const geometry = dressGeometry(piecesOf(dress).shin, s);
  const b = new THREE.Group();
  b.scale.set(dress.body.build, dress.height, dress.body.build);
  const legL = new THREE.Mesh(), legR = new THREE.Mesh();
  const shinL = new THREE.Mesh(geometry), shinR = new THREE.Mesh(geometry);
  legL.position.set(0, .86 * s, -.11 * s); legR.position.set(0, .86 * s, .11 * s);
  shinL.position.y = shinR.position.y = -KNEE * s;
  b.add(legL, legR); legL.add(shinL); legR.add(shinR);
  const v = { body: b, legL, legR, shinL, shinR, armL: new THREE.Mesh(), armR: new THREE.Mesh(),
    foreL: new THREE.Mesh(), foreR: new THREE.Mesh(), phase: 0, danceT: 0 } as PedView;
  const reset = () => {
    b.position.set(0, 0, 0);
    for (const part of [b, legL, legR, shinL, shinR]) part.rotation.set(0, 0, 0);
  };
  function verify(action: string) {
    b.updateMatrixWorld(true);
    let low = Infinity;
    for (const shin of [shinL, shinR]) {
      const p = geometry.attributes.position;
      for (let i = 0; i < p.count; i++) low = Math.min(low, point.fromBufferAttribute(p, i).applyMatrix4(shin.matrixWorld).y);
    }
    assert.ok(low >= -.005 && low < .05, `${action} ${body}/${height}/${shoes}: ${low}`);
    frames++;
  }
  for (const sprint of [false, true]) {
    const poses = new Set<string>();
    for (const key of GAIT_KEYS) {
      const speed = footPace(PEDS[PLAYER_ARCHETYPE].runSpeed, sprint, false);
      v.phase = 0;
      for (let i = 0; i < 60; i++) {
        reset();
        gaitPose(v, GAITS[key], 1 / 60, speed, s);
        if (i % 2) b.rotation.y += .2; // extra upper-body rotation while holding an item
        plantFoot(v);
        verify(key);
        if (i === 10) poses.add([legL.rotation.z, shinR.rotation.z, v.armL.rotation.z].map(n => n.toFixed(3)).join('/'));
      }
    }
    assert.equal(poses.size, GAIT_KEYS.length, 'distinct poses at each pace');
  }
  for (let i = 0; i <= 60; i++) {
    v.phase = i * Math.PI / 30;
    for (const crouch of [1, (i + 1) / 61]) {
      reset();
      applyCombatPose(v, { crouch, side: 0, hug: 0 }, 3);
      assert.equal(b.position.y, -stanceDrop(crouch));
      assert.ok(legL.rotation.z > 0 && legR.rotation.z > 0);
      verify('crouch');
    }
    for (const side of [-.75, 0, .75]) {
      reset();
      applyCombatPose(v, { crouch: 1, side, hug: 1 }, 3);
      verify('cover');
    }
    reset(); skating(v, 1 / 30, 5, s); verify('skate');
  }
  for (let i = 0; i <= FLOOR.length * 7 * 30; i++) {
    reset(); dancing(v, 1 / 30, i / 30); verify('dance');
  }
  outfits++;
}
console.log(`PASS ${outfits} outfits, ${frames} floor poses`);
