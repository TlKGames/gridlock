import type { VendorSong } from '../../shared/packs/types';

/** Partials of a tine (frequency ratio, level): a bright fundamental and a few metallic overtones. */
const TINE: [number, number][] = [[1, 1], [2, 0.28], [3, 0.09], [4.2, 0.06]];
/** The longest a tine rings (s). */
const RING_MAX = 2.5;
/** Loudspeaker wobble: rate (Hz) and depth (fraction of pitch). */
const WOBBLE_HZ = 5.5, WOBBLE = 0.004;

const SEMI: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "E5:2 r:1" → [frequency (0 = rest), units][]. */
export function parseNotes(s: string): [number, number][] {
  return s.trim().split(/\s+/).map((tok) => {
    const [n, len] = tok.split(':');
    const units = Number(len);
    const m = /^([A-G])(#|b)?(\d)$/.exec(n);
    if (!m) return [0, units];
    const midi = 12 * (Number(m[3]) + 1) + SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
    return [440 * 2 ** ((midi - 69) / 12), units];
  });
}

/** The sample rate songs are made at (a music box needs no more; the browser resamples). */
export const SONG_RATE = 22050;
const BLOCK = 2048;

function wobble(wob: Float32Array, rate: number, start: number): void {
  const end = Math.min(start + BLOCK, wob.length);
  for (let i = start; i < end; i++) wob[i] = 1 + WOBBLE * Math.sin(2 * Math.PI * WOBBLE_HZ * i / rate);
}

function peakOf(out: Float32Array, start: number): number {
  const end = Math.min(start + BLOCK, out.length);
  let peak = 0;
  for (let i = start; i < end; i++) peak = Math.max(peak, Math.abs(out[i]));
  return peak;
}

function scale(out: Float32Array, start: number, k: number): void {
  const end = Math.min(start + BLOCK, out.length);
  for (let i = start; i < end; i++) out[i] *= k;
}

/** A song rendered as one seamless loop of samples (notes still ringing at the end carry over to
 *  the start), peaking at 0.8: bounded steps even within a note, so the game can spread the work over frames
 *  (renderSong does it all at once). The last step's value is the samples. */
export function* songSteps(song: VendorSong, rate = SONG_RATE): Generator<void, Float32Array<ArrayBuffer>> {
  const unitS = 60 / song.bpm * (4 / song.unit);
  const melody = parseNotes(song.melody);
  const units = melody.reduce((a, [, u]) => a + u, 0);
  const n = Math.round(units * unitS * rate);
  const out = new Float32Array(n);
  // The loudspeaker's wobble, as a pitch factor per sample of the loop.
  const wob = new Float32Array(n);
  for (let i = 0; i < n; i += BLOCK) { wobble(wob, rate, i); yield; }
  const voices: [[number, number][], number, number][] = [[melody, 1, 0.9],
    song.bass ? [parseNotes(song.bass), 0.55, 1.3] : [melody.map(([f, u]) => [f / 2, u]), 0.3, 1.1]];
  for (const [notes, level, ring] of voices) {
    let t = 0;
    for (const [f, u] of notes) {
      if (f > 0) yield* pluck(out, wob, rate, Math.round(t * rate), f, level, ring * (440 / f) ** 0.3);
      t += u * unitS;
    }
  }
  let peak = 0;
  for (let i = 0; i < n; i += BLOCK) { peak = Math.max(peak, peakOf(out, i)); yield; }
  const k = peak > 0 ? 0.8 / peak : 1;
  for (let i = 0; i < n; i += BLOCK) { scale(out, i, k); yield; }
  return out;
}

export function renderSong(song: VendorSong, rate = SONG_RATE): Float32Array<ArrayBuffer> {
  const it = songSteps(song, rate);
  for (;;) { const r = it.next(); if (r.done) return r.value; }
}

/** One plucked tine into the loop at sample `at`, ringing for about `ring` s (wrapping round). */
function* pluck(out: Float32Array, wob: Float32Array, rate: number, at: number, f: number, level: number, ring: number): Generator<void> {
  const n = out.length;
  const attack = Math.max(1, Math.round(0.003 * rate));
  for (const [k, a] of TINE) {
    const fk = f * k;
    if (fk > rate / 2.2) continue;
    // Overtones die away faster than the fundamental; it's done once down 40 dB, or after RING_MAX
    // (faded out over its last stretch, not cut off).
    const tau = ring * rate / k ** 0.7;
    const len = Math.min(n, Math.round(tau * 4.6), RING_MAX * rate);
    const fade = Math.max(1, len * 0.2);
    const fall = Math.exp(-1 / tau), step = 2 * Math.PI * fk / rate;
    const state = { phase: 0, env: level * a };
    for (let start = 0; start < len; start += BLOCK) {
      mix(out, wob, at, start, Math.min(len, start + BLOCK), len, attack, fade, fall, step, state);
      yield;
    }
  }
}

// Keep the sample loop outside the generator. V8 can keep the phase and
// envelope in registers, saving just two numbers at each yield boundary.
function mix(out: Float32Array, wob: Float32Array, at: number, start: number, end: number,
  len: number, attack: number, fade: number, fall: number, step: number, state: { phase: number; env: number }): void {
  let { phase, env } = state;
  let j = (at + start) % out.length;
  for (let i = start; i < end; i++) {
    phase += step * wob[j];
    out[j] += (i < attack ? i / attack : 1) * Math.min(1, (len - i) / fade) * env * Math.sin(phase);
    env *= fall;
    if (++j === out.length) j = 0;
  }
  state.phase = phase;
  state.env = env;
}
