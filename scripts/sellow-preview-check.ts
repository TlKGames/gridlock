// Sellow regression: a requested building photo must replace the phone's placeholder.
// Runs on the unchanged, proven scene-to-canvas path with a deterministic canvas stub.
import assert from 'node:assert/strict';
import { ListingPhotos } from '../src/client/render/listingPhotos';
import type { City } from '../src/shared/world/cityTypes';
import type { Stage } from '../src/client/render/scene';
import type { Ground } from '../src/client/render/ground';

const oldDocument = (globalThis as { document?: Document }).document;
const jpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
let draws = 0, graded = 0, snapshots = 0, ready = 0;
const canvas = {
  width: 0, height: 0,
  getContext: () => ({
    drawImage: (...args: unknown[]) => {
      draws++;
      assert.equal(args.length, 9, 'a centered crop is drawn at the listing resolution');
      assert.equal(args[5], 0); assert.equal(args[6], 0);
      assert.equal(args[7], 480); assert.equal(args[8], 320);
    },
    getImageData: (_x: number, _y: number, w: number, h: number) => {
      assert.equal(w, 480); assert.equal(h, 320);
      const data = new Uint8ClampedArray(w * h * 4);
      for (let i = 3; i < data.length; i += 4) data[i] = 255;
      return { data };
    },
    putImageData: () => { graded++; },
  }),
  toDataURL: (kind: string, quality: number) => {
    assert.equal(kind, 'image/jpeg'); assert.equal(quality, 0.86);
    return jpeg;
  },
};
Object.assign(globalThis, { document: { createElement: (tag: string) => {
  assert.equal(tag, 'canvas');
  return canvas;
} } });
try {
  const renderer = { domElement: { width: 960, height: 600 } };
  const stage = { renderer, snapshot: () => { snapshots++; } } as unknown as Stage;
  const ground = { prepare: () => true } as unknown as Ground;
  const r = { x0: 90, y0: 90, x1: 110, y1: 110 };
  const city = { lots: [{ rect: r, front: -1, building: { rect: r, h: 10 } }] } as unknown as City;
  const photos = new ListingPhotos(stage, ground, city, { value: 0 }, function* () {});
  photos.onReady = () => { ready++; };
  const first = { key: 'Harbor Assurance', x: 100, y: 100, price: 15000 };
  const second = { key: 'Next business', x: 101, y: 99, price: 5000 };
  assert.equal(photos.photo(first), '', 'new request starts with the placeholder');
  photos.pump();
  assert.equal(photos.photo(first), jpeg, 'the first preview is available after capture');
  assert.equal(ready, 1, 'the phone is told to redraw');
  assert.equal(photos.photo(second), '', 'the next listing is queued normally');
  photos.pump();
  assert.equal(photos.photo(second), jpeg, 'the second preview is not blocked');
  assert.equal(ready, 2);
  assert.equal(draws, 2); assert.equal(graded, 2); assert.equal(snapshots, 2);
  assert.equal(canvas.width, 480); assert.equal(canvas.height, 320);
  assert.equal(photos.photo(first), jpeg, 'finished photo stays in the cache');
  console.log('Sellow photo previews: both requests replace the placeholder and notify the phone.');
} finally {
  Object.assign(globalThis, { document: oldDocument });
}
