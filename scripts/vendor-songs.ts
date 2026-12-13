// Silent check of the ice cream van's songs (client/audio/vendorSynth.ts renders them; Bayhaven's
// are in universes/bayhaven/vendorSongs.ts): each parses, loops in whole bars, its bass fits inside
// the tune, and it renders clean (no NaN, not silent, no click where the loop joins).
// `npx tsx scripts/vendor-songs.ts`
import { parseNotes, renderSong, songSteps } from '../src/client/audio/vendorSynth';
import { ICE_CREAM_SONGS } from '../src/universes/bayhaven/vendorSongs';

let failures = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++; };
const RATE = 22050;
for (const s of ICE_CREAM_SONGS) {
  const mel = parseNotes(s.melody), units = mel.reduce((a, [, u]) => a + u, 0);
  const bar = s.name === 'Greensleeves' || s.name === 'Cone Zone' ? 6 : s.unit === 16 ? 8 : 8;
  const bass = s.bass ? parseNotes(s.bass).reduce((a, [, u]) => a + u, 0) : 0;
  const bad = [...s.melody.split(/\s+/), ...(s.bass ?? '').split(/\s+/).filter(Boolean)].filter((t) => !/^(?:[A-G][#b]?\d|r):\d+$/.test(t));
  const t0 = performance.now();
  const out = renderSong(s, RATE);
  const ms = performance.now() - t0;
  let worst = 0;
  const it = songSteps(s, RATE);
  for (;;) {
    const a = performance.now(), r = it.next();
    worst = Math.max(worst, performance.now() - a);
    if (r.done) {
      check(Buffer.from(out.buffer).equals(Buffer.from(r.value.buffer)), `${s.name}: fallback samples match`);
      break;
    }
  }
  check(worst < 12, `${s.name}: fallback step below 12 ms (slowest ${worst.toFixed(1)} ms)`);
  let peak = 0, nan = false, rms = 0;
  for (const v of out) { if (!Number.isFinite(v)) nan = true; peak = Math.max(peak, Math.abs(v)); rms += v * v; }
  rms = Math.sqrt(rms / out.length);
  const seam = Math.abs(out[out.length - 1] - out[0]);
  check(bad.length === 0, `${s.name}: every note reads (${mel.length} notes${bad.length ? `; bad: ${bad.join(' ')}` : ''})`);
  check(units % bar === 0, `${s.name}: loops in whole bars (${units} units, ${units / bar} bars of ${bar})`);
  check(!s.bass || bass <= units, `${s.name}: the bass fits under the tune (${bass} of ${units})`);
  check(!nan && Math.abs(peak - 0.8) < 0.01 && rms > 0.05, `${s.name}: renders clean, ${(out.length / RATE).toFixed(1)} s, rms ${rms.toFixed(2)} (${ms.toFixed(0)} ms)`);
  check(seam < 0.05, `${s.name}: no click where the loop joins (step ${seam.toFixed(3)})`);
}
console.log(failures ? `${failures} check(s) failed` : 'all song checks passed');
process.exit(failures ? 1 : 0);
