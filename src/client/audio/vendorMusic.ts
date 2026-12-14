// A vendor's music (an ice cream van's: VehicleSpec.songs): a music box playing its song on a loop
// out of the van, heard from the nearest one with its music on and fading with distance. The songs
// are written as notes (packs VendorSong) and played here on a synthesized music box: plucked
// tines that ring on, with a bass under the tune when the song has one (else the tune doubled an
// octave down, softly) and a little wobble like a tired loudspeaker.
import type { VendorSong } from '../../shared/packs/types';
import { SONG_RATE, songSteps } from './vendorSynth';
import type { Sound } from './sound';

/** How loud the music is beside the van (before the game volume). */
const GAIN = 0.32;
// Only half the 3 ms synthesis budget runs on the frame's critical path.
const COPY_MS = 1, FALLBACK_MS = 1.5;
// Coarse clocks can report the same timestamp for an entire frame.
const MAX_STEPS = 64;

/** Plays the music of the nearest van with its music on, following it. */
export class VendorMusic {
  private buffers = new Map<VendorSong, AudioBuffer>();
  private src: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;
  private song: VendorSong | null = null;
  private worker: Worker | null = null;
  private blocked = false;
  private copy: { buffer: AudioBuffer; offset: number } | null = null;
  private pending: VendorSong | null = null;
  private ready: Float32Array<ArrayBuffer> | null = null;
  private idle: number | null = null;
  private making: ReturnType<typeof songSteps> | null = null;

  constructor(private sound: Sound) {}

  /** Every frame: the nearest van playing (its position and song), or null. */
  update(at: { x: number; y: number; song: VendorSong } | null): void {
    const out = this.sound.out;
    if (!out) return;
    const { ctx, master } = out;
    if (at && at.song !== this.song) this.stop();
    const want = at ? GAIN * this.sound.falloff(at.x, at.y) : 0;
    if (at && want > 0.002 && !this.src) {
      const buf = this.buffers.get(at.song);
      // Finish one request at a time even if two vans keep trading places.
      if (!buf) { this.make(ctx, this.pending ?? at.song); return; }
      this.src = ctx.createBufferSource();
      this.src.buffer = buf;
      this.src.loop = true;
      this.gain = ctx.createGain();
      this.gain.gain.value = 0;
      this.src.connect(this.gain).connect(master);
      // Joining a van that's been playing a while: somewhere in its song, not always the top.
      this.src.start(ctx.currentTime, (performance.now() / 1000) % buf.duration);
      this.song = at.song;
    }
    if (!this.src || !this.gain) return;
    this.gain.gain.setTargetAtTime(want, ctx.currentTime, 0.2);
    if (want === 0 && this.gain.gain.value < 0.003) this.stop();
  }

  /** Only update() can start playback. A late reply must never start a van
   *  that has left earshot, or replace the current van's tune. */
  private make(ctx: AudioContext, song: VendorSong): void {
    if (!this.pending) {
      this.pending = song;
      if (!this.blocked) {
        try {
          const worker = new Worker(new URL('./vendorWorker.ts', import.meta.url), { type: 'module' });
          this.worker = worker;
          worker.onmessage = (event: MessageEvent<Float32Array<ArrayBuffer>>) => {
            if (this.worker !== worker) return;
            this.ready = event.data;
            worker.terminate();
            this.worker = null;
          };
          worker.onerror = worker.onmessageerror = () => {
            if (this.worker === worker) this.fallback();
          };
          worker.postMessage(song);
        } catch { this.fallback(); }
      }
    }
    if (this.worker) return;
    if (!this.ready) {
      this.making ??= songSteps(song);
      this.synthesize();
      // Make progress even on busy frames. Use spare time for at most one
      // additional slice, without queuing a backlog or starting playback.
      if (!this.ready && this.idle === null && typeof requestIdleCallback === 'function') {
        this.idle = requestIdleCallback(deadline => {
          this.idle = null;
          if (deadline.timeRemaining() >= FALLBACK_MS + 0.5) this.synthesize();
        });
      }
      return;
    }
    const until = performance.now() + COPY_MS;
    // The longest loops span several megabytes. Bound the main-thread
    // handoff as well as synthesis and leave source startup to the next frame.
    const copy = this.copy ??= { buffer: ctx.createBuffer(1, this.ready.length, SONG_RATE), offset: 0 };
    while (copy.offset < this.ready.length) {
      if (performance.now() >= until) return;
      const chunk = this.ready.subarray(copy.offset, copy.offset + 65536);
      copy.buffer.copyToChannel(chunk, 0, copy.offset);
      copy.offset += chunk.length;
    }
    this.buffers.set(song, copy.buffer);
    this.cancel();
  }

  private synthesize(): void {
    if (!this.making || this.ready) return;
    const until = performance.now() + FALLBACK_MS;
    for (let i = 0; i < MAX_STEPS; i++) {
      const r = this.making.next();
      if (r.done) { this.ready = r.value; break; }
      if (performance.now() >= until) break;
    }
  }

  private fallback(): void {
    this.worker?.terminate();
    this.worker = null;
    this.blocked = true;
  }

  private cancel(): void {
    if (this.idle !== null) cancelIdleCallback(this.idle);
    this.idle = null;
    this.worker?.terminate();
    this.worker = null;
    this.pending = null;
    this.ready = null;
    this.making = null;
    this.copy = null;
  }

  dispose(): void {
    this.cancel();
    this.stop();
    this.buffers.clear();
  }

  private stop(): void {
    if (!this.src || !this.gain) return;
    this.src.stop();
    this.src.disconnect(); this.gain.disconnect();
    this.src = null; this.gain = null; this.song = null;
  }
}
