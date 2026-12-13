// Control the arrival order independently of machine speed. The browser
// trace exercises the real Worker and AudioContext.
import assert from 'node:assert/strict';
import type { Sound } from '../src/client/audio/sound';
import { VendorMusic } from '../src/client/audio/vendorMusic';
import { renderSong, SONG_RATE } from '../src/client/audio/vendorSynth';
import type { VendorSong } from '../src/shared/packs/types';

const jobs: Job[] = [];
class Job {
  song!: VendorSong;
  terminated = false;
  onmessage!: (e: { data: Float32Array }) => void;
  onerror!: () => void;
  postMessage(song: VendorSong) { this.song = song; jobs.push(this); }
  terminate() { this.terminated = true; }
}
const starts: Float32Array[] = [];
let stopped = 0;
const ctx = {
  currentTime: 1,
  createBuffer(_: number, n: number, rate: number) {
    assert.equal(rate, SONG_RATE);
    const samples = new Float32Array(n);
    return { samples, duration: n / rate, copyToChannel(data: Float32Array, channel: number, offset: number) {
      assert.equal(channel, 0);
      assert(data.length <= 65536);
      samples.set(data, offset);
    } };
  },
  createBufferSource() {
    return {
      loop: false, buffer: null as null | { samples: Float32Array },
      connect: (gain: unknown) => gain, disconnect() {},
      start() { assert(this.loop); starts.push(this.buffer!.samples); },
      stop() { stopped++; },
    };
  },
  createGain: () => ({ gain: { value: 0, setTargetAtTime() {} }, connect() {}, disconnect() {} }),
};
const music = new VendorMusic({ out: { ctx, master: {} }, falloff: () => 1 } as unknown as Sound);
const van = (name: string, melody: string) => ({ x: 1, y: 2, song: { name, melody, bpm: 120, unit: 8 as const } });
const a = van('A', 'A4:16'), b = van('B', 'B4:1'), c = van('C', 'C4:1');
function until(test: () => boolean, at: typeof a) {
  for (let i = 0; i < 1000 && !test(); i++) music.update(at);
  assert(test());
}
const original = globalThis.Worker;
try {
  globalThis.Worker = Job as unknown as typeof Worker;
  music.update(a);
  music.update(b);
  assert.equal(jobs.length, 1);
  const samples = renderSong(a.song);
  jobs[0].onmessage({ data: samples });
  music.update(null);
  assert.equal(starts.length, 0);
  until(() => jobs.length === 2, b);
  assert.equal(jobs[1].song, b.song);
  assert.equal(starts.length, 0, 'no stale playback');
  jobs[1].onmessage({ data: renderSong(b.song) });
  until(() => starts.length === 1, b);
  music.update(a);
  assert.deepEqual(starts[1], samples, 'cache hit including the last partial chunk');
  music.update(c);
  jobs[2].onerror();
  until(() => starts.length === 3, c);
  assert.deepEqual(starts[2], renderSong(c.song), 'worker error falls back to the same samples');
  music.dispose();
  assert.equal(stopped, 3);
  const other = new VendorMusic({ out: { ctx, master: {} }, falloff: () => 1 } as unknown as Sound);
  other.update(a);
  other.dispose();
  jobs[3].onmessage({ data: samples });
  assert(jobs.every(j => j.terminated));
  assert.equal(starts.length, 3);
  console.log('Passed van change, cached loop, worker failure, fallback and disposal');
} finally {
  globalThis.Worker = original;
}
