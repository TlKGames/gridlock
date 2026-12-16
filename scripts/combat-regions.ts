import * as THREE from 'three';
// Pure geometry, stance and authoritative feedback contracts. No renderer or live server needed.
export {};
import assert from 'node:assert/strict';
await import('../src/shared/packs');
const { hitPedRegions, REGION, REGION_DAMAGE } = await import('../src/shared/sim/hitRegions');
const { clearMuzzle } = await import('../src/shared/sim/muzzleClear');
const { crouchFor, CROUCH_DROP } = await import('../src/shared/sim/combatStance');
const { footPace } = await import('../src/shared/sim/physics');
const { BTN, FX } = await import('../src/shared/protocol');
const { CombatFeedback } = await import('../src/client/game/combatFeedback');
const { CombatTelemetry } = await import('../src/client/game/combatTelemetry');
const { CombatFeel } = await import('../src/client/game/combatFeel');
const { crouchPose } = await import('../src/client/render/crouchPose');
type Pose = import('../src/shared/sim/hitRegions').HitPose;
let checks = 0;
const check = (name: string, test: () => void) => { test(); checks++; console.log(`PASS ${name}`); };
const at: Pose = { x: 0, y: 0, foot: 0, angle: 0 };
const hit = (z: number, y = 0, pose: Pose = at) => hitPedRegions(-5, y, z, 10, 0, 0, pose);
check('head, torso, arms and legs are different impact regions', () => {
  assert.equal(hit(1.8)?.region, REGION.head);
  assert.equal(hit(1.2)?.region, REGION.body);
  assert.equal(hit(1.2, 0.37)?.region, REGION.extremity);
  assert.equal(hit(0.35, 0.12)?.region, REGION.extremity);
});
check('shoulder graze is not an oversized headshot', () => {
  assert.equal(hit(1.8, 0.3), null);
  assert.equal(hit(2.05), null);
  assert.equal(hit(1.55, 0.35), null);
});
check('region damage tuning is explicit', () => {
  assert.equal(REGION_DAMAGE[REGION.head], 2);
  assert.equal(REGION_DAMAGE[REGION.body], 1);
  assert.equal(REGION_DAMAGE[REGION.extremity], 0.65);
});
check('crouching lowers the head and torso, without sinking feet', () => {
  const p = { ...at, crouched: true };
  assert.equal(hit(1.8, 0, p), null);
  assert.equal(hit(1.8 - CROUCH_DROP, 0, p)?.region, REGION.head);
  assert.equal(hit(1.2 - CROUCH_DROP, 0, p)?.region, REGION.body);
  assert.equal(hit(0.1, 0, p)?.region, REGION.extremity);
  assert.equal(hit(-0.1, 0, p), null);
});
check('downed and non-humanoid actors never receive invented headshots', () => {
  assert.equal(hit(0.3, 0, { ...at, down: true })?.region, REGION.body);
  assert.equal(hit(1.8, 0, { ...at, down: true }), null);
  assert.equal(hit(1.8, 0, { ...at, neutral: true })?.region, REGION.body);
});
check('raised floors translate the volumes', () => {
  assert.equal(hit(6.8, 0, { ...at, foot: 5 })?.region, REGION.head);
  assert.equal(hit(1.8, 0, { ...at, foot: 5 }), null);
});
check('vertical, inside, zero-length and finite segment traces', () => {
  assert.equal(hitPedRegions(0, 0, 4, 0, 0, -5, at)?.region, REGION.head);
  assert.equal(hitPedRegions(0, 0, 1.2, 1, 0, 0, at)?.t, 0);
  assert.equal(hitPedRegions(0, 0, 1.8, 0, 0, 0, at)?.t, 0);
  assert.equal(hitPedRegions(-5, 0, 1.2, 1, 0, 0, at), null);
  assert.equal(hitPedRegions(-5, 0, NaN, 10, 0, 0, at), null);
});
check('body-first seams do not randomly award critical damage', () => {
  assert.equal(hit(1.6)?.region, REGION.body);
});
check('rotated and translated scenes preserve first-impact results (180 cases)', () => {
  for (let i = 0; i < 60; i++) {
    const a = i * 0.103, c = Math.cos(a), s = Math.sin(a);
    for (const [z, y] of [[1.8, 0], [1.2, 0], [1.2, 0.37]]) {
      const expected = hit(z, y)!;
      const actual = hitPedRegions(7 - 5 * c - y * s, 11 - 5 * s + y * c, z + 3, 10 * c, 10 * s, 0, { x: 7, y: 11, foot: 3, angle: a });
      assert.equal(actual?.region, expected.region);
      assert.ok(Math.abs(actual!.t - expected.t) < 1e-8);
    }
  }
});
check('a clear muzzle stays put; a blocked barrel stays in front of cover', () => {
  const muzzle = { x: 1, y: 0, z: 1.4 };
  assert.deepEqual(clearMuzzle(0, 0, muzzle, () => null), muzzle);
  assert.deepEqual(clearMuzzle(0, 0, muzzle, () => 0.5), { x: 0.49, y: 0, z: 1.4 });
  assert.deepEqual(clearMuzzle(0, 0, muzzle, () => 0), { x: 0, y: 0, z: 1.4 });
});
check('crouch is held, overrides sprint and is canceled by jump or unavailable states', () => {
  assert.equal(crouchFor(BTN.crouch | BTN.sprint), true);
  assert.equal(crouchFor(BTN.crouch | BTN.jump), false);
  assert.equal(crouchFor(BTN.crouch, true), false);
  assert.equal(crouchFor(0), false);
  assert.equal(footPace(10, true, false, true), 4.5);
  assert.equal(footPace(10, true, true, true), 4.5);
  assert.equal(footPace(10, true, false), 14.5);
});
check('crouch pose lowers the upper body and bends both knees', () => {
  const joint = () => new THREE.Mesh();
  const v = { phase: 0, body: new THREE.Group(), legL: joint(), legR: joint(), shinL: joint(), shinR: joint() };
  crouchPose(v as never, true, 0);
  assert.equal(v.body.position.y, -CROUCH_DROP);
  assert.ok(v.legL.rotation.z > 0 && v.shinL.rotation.z < 0);
});
check('feedback identifies the server victim, distinguishes headshots, and ignores rejected damage', () => {
  // Exercise the actual consumer, with the display ports stubbed instead of creating a DOM.
  const marks: string[] = [], flinches: number[] = [];
  const feel = Object.assign(Object.create(CombatFeel.prototype) as object, {
    pid: 1, me: { x: 0, y: 0 }, feedback: new CombatFeedback(), telemetry: new CombatTelemetry(),
    crosshair: { confirm: (kind: string) => marks.push(kind) },
    sound: { play: () => {} }, flinch: (id: number) => flinches.push(id),
  }) as unknown as InstanceType<typeof CombatFeel>;
  const damage = (id: number, on: number, region: number, amount: number) =>
    [FX.Damage, 10, 0, id, 1, on, 0, 1, amount, 0, 1 << region, 0, 0, 0, 1, 1, 100];
  feel.events([damage(1, 9, REGION.head, 20)]);
  assert.deepEqual(marks, ['head']); assert.deepEqual(flinches, [9]);
  feel.events([damage(2, 7, REGION.body, 0)]);
  assert.equal(marks.length, 1); assert.deepEqual(flinches, [9]);
  feel.events([damage(3, 7, REGION.body, 10)]);
  assert.equal(marks[1], 'hit');
});
console.log(`${checks} combat contract groups passed`);
