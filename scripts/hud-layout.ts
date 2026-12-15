// Exercise the badge solver with desktop HUD rectangles. Browser measurements
// and the route used to collect them are in docs/BRANCH-09-VALIDATION.md.
import assert from 'node:assert/strict';
import { placeBadge, type Side } from '../src/client/hud/hudLayout';

const rect = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });
const status = rect(936, 18, 1258, 236);
const blocks = [
  status, rect(1008, 244, 1258, 570), rect(1098, 601, 1258, 700),
  rect(22, 18, 422, 87), rect(16, 95, 368, 342), rect(22, 350, 402, 430),
  rect(22, 456, 242, 700), rect(368, 638, 912, 702), rect(535, 12, 745, 60),
  rect(440, 64, 840, 136),
];
const at = placeBadge(1206, 96, 'below', 39, 1280, 720, [status])!;
assert.ok(at.x < 936 && at.y > 96);
assert.ok(Math.abs((at.y - 360) / (at.x - 640) - (96 - 360) / (1206 - 640)) < 1e-6);
assert.deepEqual(placeBadge(640, 350, 'above', 40, 1280, 720, blocks, false), { x: 640, y: 350 });
assert.equal(placeBadge(640, 350, 'above', 40, 1280, 720, [rect(0, 0, 1280, 720)]), null);
// The pin fits, but the floor and distance text does not.
assert.notEqual(placeBadge(900, 100, 'below', 134, 1280, 720, [status])!.x, 900);

for (const score of [false, true]) {
  const panels = score ? [...blocks, rect(440, 144, 840, 630)] : blocks;
  for (let degree = 0; degree < 360; degree++) {
    const a = degree * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a);
    const kx = 575 / Math.abs(dx), ky = (dy < 0 ? 264 : 295) / Math.abs(dy);
    const side: Side = kx < ky ? (dx < 0 ? 'right' : 'left') : (dy < 0 ? 'below' : 'above');
    for (const label of [40, 103, 134]) {
      const p = placeBadge(640 + dx * Math.min(kx, ky), 360 + dy * Math.min(kx, ky), side, label, 1280, 720, panels);
      assert.ok(p, 'no position at ' + degree);
      const { x, y } = p;
      const l = side === 'left' ? x - 25 - label : side === 'right' ? x + 25 : x - label / 2;
      const t = y + (side === 'above' ? -37 : side === 'below' ? 23 : -8);
      for (const b of [rect(x - 27, y - 27, x + 27, y + 27), rect(l, t, l + label, t + 14)]) {
        assert.ok(b.left >= 0 && b.right <= 1280 && b.top >= 0 && b.bottom <= 720);
        for (const r of [...panels, rect(512, 288, 768, 432)]) {
          assert.ok(b.left >= r.right || b.right <= r.left || b.top >= r.bottom || b.bottom <= r.top);
        }
      }
    }
  }
}
console.log('PASS HUD bearings, label footprints, occupied panels and clear driving center');
