// Game sounds: CC0 recordings from Freesound (ASSETS.md), prepared by tools/blender/prep_audio.py
// into src/client/sfx/ and all leveled alike, so the mix lives in VOICES below. Distance-attenuated.
// The siren is one looping voice that follows the nearest siren; engines are in engines.ts.
import { BOOM } from '../../shared/protocol';
import { groundOf, isWayStrip } from '../../shared/world/levels';
import { heightAt } from '../../shared/world/ways';
import { ENGINES, EngineVoice, TRAFFIC } from './engines';
import { LoopVoice } from './loopVoice';
import { playTune } from './handset';
import { glassBuffer } from './glass';
import { type Line, playOnLine } from './phoneVoice';

/** Every voice the game plays: its recording, gain, pitch wobble (random ± fraction) and the least
 *  time between two plays (rapid-fire weapons would otherwise stack dozens of copies). */
const VOICES: Record<string, { file: string; gain: number; vary?: number; gap?: number; range?: number; rate?: number }> = {
  pistol: { file: 'pistol', gain: 0.55, vary: 0.05 },
  revolver: { file: 'revolver', gain: 0.6, vary: 0.04 },
  smg: { file: 'smg', gain: 0.45, vary: 0.06 },
  shotgun: { file: 'shotgun', gain: 0.65, vary: 0.04 },
  rifle: { file: 'rifle', gain: 0.55, vary: 0.05 },
  sniper: { file: 'sniper', gain: 0.7, vary: 0.03 },
  minigun: { file: 'minigun', gain: 0.38, vary: 0.05 },
  flame: { file: 'flame', gain: 0.4, vary: 0.08, gap: 0.3 },
  launcher: { file: 'launcher', gain: 0.55, vary: 0.04 },
  rocket: { file: 'rocket', gain: 0.55, vary: 0.04 },
  cannon: { file: 'cannon', gain: 0.85, vary: 0.03 },
  snowHit: { file: 'punch', gain: .2, rate: 1.5, vary: .1, gap: .08 },
  punch: { file: 'punch', gain: 0.45, vary: 0.1 },
  /** A boot on someone down: the punch, lower and heavier. */
  stomp: { file: 'punch', gain: 0.6, vary: 0.06, rate: 0.72 },
  /** Your shot landing (a hit marker's tick: a ball's clack, quick and high), a kill (lower,
   *  fuller), and a hit you take (a dull thump). */
  hitmark: { file: 'pool_clack', gain: 0.2, vary: 0.05, rate: 1.7, gap: 0.05 },
  killmark: { file: 'pool_clack', gain: 0.32, rate: 1.05 },
  headmark: { file: 'pool_clack', gain: 0.25, rate: 2.0, gap: 0.04 },
  armormark: { file: 'pool_clack', gain: 0.2, rate: 1.3, gap: 0.04 },
  breakmark: { file: 'pool_clack', gain: 0.3, rate: 0.8, gap: 0.04 },
  downmark: { file: 'pool_clack', gain: 0.26, rate: 1.2, gap: 0.04 },
  reloadstart: { file: 'pool_clack', gain: 0.1, rate: 0.65, gap: 0.1 },
  reloadload: { file: 'pool_clack', gain: 0.13, rate: 1.1, gap: 0.1 },
  hurt: { file: 'punch', gain: 0.42, vary: 0.08, rate: 0.82, gap: 0.12 },
  swing: { file: 'swing', gain: 0.3, vary: 0.1 },
  throw: { file: 'swing', gain: 0.3, vary: 0.12 },
  slash: { file: 'slash', gain: 0.35, vary: 0.08 },
  firework: { file: 'boom', gain: .65, rate: 1.55, vary: .1, range: 115, gap: .45 },
  fireworkFinale: { file: 'boom', gain: .95, rate: 1.13, range: 140, gap: .45 },
  fireworkCrackle: { file: 'tire_pop', gain: .48, rate: 1.8, vary: .12, range: 105, gap: .45 },
  boom: { file: 'boom', gain: 1, vary: 0.06 },
  /** A grenade (protocol BOOM.sharp): the boom tighter and higher, with a rifle's crack on top. */
  grenade: { file: 'boom', gain: 0.85, vary: 0.05, rate: 1.3 },
  grenade_crack: { file: 'rifle', gain: 0.5, vary: 0.05, rate: 0.7 },
  /** A molotov bursting (BOOM.fire): the bottle smashing (made in code: audio/glass.ts), then the
   *  fire catching with a whoosh. */
  glass: { file: 'glass', gain: 0.42, vary: 0.08 },
  ignite: { file: 'flame', gain: 0.55, vary: 0.1, rate: 0.85 },
  /** A tire blowing (FX.Blowout): its bang, then the air rushing out (`blowout`). */
  tire_pop: { file: 'tire_pop', gain: 0.4, vary: 0.06, gap: 0.05 },
  tire_hiss: { file: 'tire_hiss', gain: 0.32, vary: 0.1, gap: 0.2 },
  crash: { file: 'crash', gain: 0.4, vary: 0.1, gap: 0.08 },
  /** Street furniture knocked over (game/propHits.ts): the same clank, lighter and a touch higher. */
  knock: { file: 'crash', gain: 0.3, vary: 0.12, gap: 0.1, rate: 1.12 },
  /** A car stopped dead by a hydrant or a post: the clank slowed into a dull thunk. */
  thunk: { file: 'crash', gain: 0.24, vary: 0.08, gap: 0.3, rate: 0.6 },
  splash: { file: 'splash', gain: 0.5, vary: 0.08 },
  /** Pushing through a hedge, and a car breaking through one (render/hedgeView.ts): kept quiet,
   *  under the traffic. */
  rustle: { file: 'rustle', gain: 0.22, vary: 0.12, gap: 0.35 },
  hedge_break: { file: 'hedge_break', gain: 0.36, vary: 0.1, gap: 0.12 },
  horn: { file: 'horn', gain: 0.35, vary: 0.03 },
  horn_small: { file: 'horn_small', gain: 0.32, vary: 0.03 },
  horn_deep: { file: 'horn_deep', gain: 0.38, vary: 0.03 },
  horn_air: { file: 'horn_air', gain: 0.42, vary: 0.02 },
  horn_bus: { file: 'horn_bus', gain: 0.4, vary: 0.02 },
  horn_icecream: { file: 'horn_icecream', gain: 0.3, gap: 4.5 },
  cash: { file: 'cash', gain: 0.22 },
  /** Payphones ringing for you (silent until the CC0 recording is fetched and prepared). Your cell
   *  phone's ringtone and text chirp are synthesized (audio/handset.ts, `tune`). */
  phone_ring: { file: 'phone_ring', gain: 0.4 },
  /** Thunder after a lightning flash (audio/weatherSound.ts), always at you: it's all round. */
  thunder_close: { file: 'thunder_close', gain: 0.45, vary: 0.08 },
  thunder_far: { file: 'thunder_far', gain: 0.35, vary: 0.1 },
  /** Doors (render/doorLeaves.ts): the latch as one opens, the leaf meeting its frame, a locked one
   *  rattled (CC0 recordings, ASSETS.md). */
  door_open: { file: 'door_open', gain: 0.25, vary: 0.06, gap: 0.08 },
  door_shut: { file: 'door_shut', gain: 0.3, vary: 0.06, gap: 0.08 },
  door_rattle: { file: 'door_rattle', gain: 0.35, vary: 0.05, gap: 0.6 },
  /** A kid going down by a parent's body, screaming (game/kidCries.ts): quiet, two recordings. */
  kid_scream_a: { file: 'kid_scream_a', gain: 0.26, vary: 0.04, gap: 0.8 },
  kid_scream_b: { file: 'kid_scream_b', gain: 0.26, vary: 0.04, gap: 0.8 },
};
/** Where the master, game and music volumes are saved (0–100) and their defaults; both settings
 *  menus set them (game/settingsRegistry.ts). Master turns the other two down together. */
export const VOLUME = {
  master: { key: 'gridlock.volume.master', def: 25 },
  game: { key: 'gridlock.volume.game', def: 50 },
  music: { key: 'gridlock.volume.music', def: 70 },
};
export type VolumeKind = keyof typeof VOLUME;

/** A saved volume (0–100), or its default. */
export const savedVolume = (k: VolumeKind): number => percent(safeGet(VOLUME[k].key), VOLUME[k].def);
/** Saves a volume (0–100) where Sound reads it next time (the front end has no Sound). */
export const saveVolume = (k: VolumeKind, p: number): void => safeSet(VOLUME[k].key, String(percent(p, VOLUME[k].def)));
/** Game sounds as saved, 0–1, master included: for sounds played outside Sound (the front end, the bars). */
export const savedGameLevel = (): number => (savedVolume('game') / 100) * (savedVolume('master') / 100);

const SIREN_GAIN = 0.3;
/** A kid crying (game/kidCries.ts): kept quiet, under the street; three recordings (ASSETS.md). */
const CRY_GAIN = 0.14;
const CRIES = ['kid_cry_a', 'kid_cry_b', 'kid_cry_c'];
/** A burst hydrant's rush of water: one loop at the nearest (ASSETS.md `hydrant`). */
const GUSH_GAIN = 0.3;
/** Tires squealing in a slide: one loop that follows the hardest slide nearby (ASSETS.md `skid`). */
const SKID_GAIN = 0.32;
/** A car running on its rims: metal grinding on the road (ASSETS.md `rim_grind`). */
const RIM_GAIN = 0.3;
/** Most sounds playing at once; past this, new ones are dropped. */
const MAX_VOICES = 28;

export interface TrafficEngine { id: number; name: string; x: number; y: number; speed: number; throttle: number }

const FILES = import.meta.glob('../sfx/*.ogg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const urlOf = (name: string) => FILES[`../sfx/${name}.ogg`];

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  /** Everything goes through it: wide open, till a blast close by dulls it a moment (`stun`). */
  private dull: BiquadFilterNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private lastPlay = new Map<string, number>();
  private playing = 0;
  private own: EngineVoice | null = null;
  private traffic = new Map<number, EngineVoice>();
  private volume: number;
  private muted: boolean;
  listenerX = 0;
  listenerY = 0;
  /** How high you are: an upper floor, a train's viaduct (0 = the street). */
  listenerZ = 0;

  /** Music (radio) volume, 0–100, separate from the game's sounds. */
  private music: number;
  /** Master volume, 0–100, over both. */
  private all: number;

  private events=new AbortController();
  dispose(){
    this.events.abort();
    if(this.ctx)void this.ctx.close();
  }
  constructor() {
    this.volume = savedVolume('game') / 100;
    this.music = savedVolume('music');
    this.all = savedVolume('master');
    this.muted = new URLSearchParams(location.search).has('mute');
    const unlock = () => { this.ensure(); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
    window.addEventListener('pointerdown', unlock, {signal:this.events.signal});
    window.addEventListener('keydown', unlock, {signal:this.events.signal});
  }

  /** The audio graph for voices made elsewhere (audio/vendorMusic.ts); null until there's been a click or key. */
  get out(): { ctx: AudioContext; master: GainNode } | null { return this.ctx && this.master ? { ctx: this.ctx, master: this.master } : null; }

  /** Game sounds, 0–1 (master included). */
  get level(): number { return this.gain; }
  private get gain(): number { return this.volume * (this.all / 100); }
  /** Master, game and music volume as the sliders show them (0–100). */
  get masterPercent(): number { return this.all; }
  get gamePercent(): number { return Math.round(this.volume * 100); }
  get musicPercent(): number { return this.music; }
  /** Music volume, 0–1 (master included). */
  get musicLevel(): number { return (this.music / 100) * (this.all / 100); }

  setMaster(p: number): void {
    this.all = percent(p, VOLUME.master.def);
    safeSet(VOLUME.master.key, String(this.all));
    this.applyGain();
  }

  setGame(p: number): void {
    this.volume = percent(p, VOLUME.game.def) / 100;
    safeSet(VOLUME.game.key, String(this.gamePercent));
    this.applyGain();
  }

  private applyGain(): void {
    if (this.master) this.master.gain.value = this.muted ? 0 : this.gain * 0.6;
  }

  /** A blast right by you: just after its bang, every sound goes dull, coming back over about `s` s. */
  stun(s: number): void {
    const f = this.dull, ctx = this.ctx;
    if (!f || !ctx) return;
    const now = ctx.currentTime, t = now + 0.1;
    f.frequency.cancelScheduledValues(now);
    f.frequency.setValueAtTime(f.frequency.value, now);
    f.frequency.exponentialRampToValueAtTime(320, t);
    f.frequency.setTargetAtTime(20000, t + s * 0.3, s * 0.3);
  }

  setMusic(p: number): void {
    this.music = percent(p, VOLUME.music.def);
    safeSet(VOLUME.music.key, String(this.music));
  }

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    try {
      const ctx = new AudioContext();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.gain * 0.6;
      const comp = ctx.createDynamicsCompressor();
      this.dull = ctx.createBiquadFilter();
      this.dull.type = 'lowpass';
      this.dull.frequency.value = 20000;
      this.master.connect(this.dull).connect(comp).connect(ctx.destination);
      const names = new Set([...Object.values(VOICES).map((v) => v.file), 'siren', 'skid', 'rim_grind', 'hydrant', ...CRIES, ...Object.keys(ENGINES)]);
      for (const name of names) this.load(name);
      this.buffers.set('glass', glassBuffer(ctx));
    } catch { this.ctx = null; }
    return this.ctx;
  }

  private loading = new Set<string>();
  /** Fetches and decodes a recording once (a missing or broken one stays silent). */
  private load(name: string): void {
    const url = urlOf(name);
    if (!this.ctx || !url || this.loading.has(name)) return;
    this.loading.add(name);
    const ctx = this.ctx;
    fetch(url).then((r) => r.arrayBuffer()).then((a) => ctx.decodeAudioData(a))
      .then((b) => this.buffers.set(name, b)).catch(() => { /* that sound stays silent */ });
  }

  /** Distance gain for a world position (null = at the listener). */
  falloff(x: number | null, y: number | null, range = 30): number {
    if (x === null || y === null) return 1;
    // Upper floors and a train's viaduct sit off the map (world/levels.ts): back over the street, and
    // the height between you and the sound muffles it like a good stretch of distance (floors and
    // walls more than a viaduct's open air).
    const g = groundOf(x, y);
    const k = isWayStrip(g.f) ? 1.5 : 4;
    const d = Math.hypot(g.x - this.listenerX, g.y - this.listenerY, (heightAt(x, y) - this.listenerZ) * k);
    return 1 / (1 + (d / range) ** 2);
  }

  /** Plays a voice at a world position (null = at the listener). */
  play(voice: string, x: number | null = null, y: number | null = null): void {
    const ctx = this.ensure();
    const v = VOICES[voice];
    if (!ctx || !this.master || !v || this.muted || this.gain <= 0) return;
    const g = this.falloff(x, y, v.range);
    const buf = this.buffers.get(v.file);
    if (g < 0.02 || !buf || this.playing >= MAX_VOICES) return;
    const t = ctx.currentTime;
    if (v.gap && t - (this.lastPlay.get(voice) ?? -1) < v.gap) return;
    this.lastPlay.set(voice, t);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = (v.rate ?? 1) * (1 + (Math.random() * 2 - 1) * (v.vary ?? 0));
    const gain = ctx.createGain();
    gain.gain.value = v.gain * g;
    src.connect(gain).connect(this.master);
    this.playing++;
    src.onended = () => { this.playing--; src.disconnect(); gain.disconnect(); };
    src.start(t);
  }

  private lines = new Map<string, Promise<AudioBuffer | null>>();

  /** Speaks a voiced line (a clip URL) down a phone line; resolves with its length in seconds once
   *  it's finished (0 straight away if there's no clip: the caller's bubble times itself then).
   *  Muted, it still waits out the line's length, so a conversation keeps its pace. */
  async line(url: string | undefined, via: Line): Promise<number> {
    const ctx = this.ensure();
    if (!ctx || !this.master || !url) return 0;
    let p = this.lines.get(url);
    if (!p) {
      p = fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((a) => ctx.decodeAudioData(a)).catch(() => null);
      this.lines.set(url, p);
    }
    const buf = await p;
    if (!buf) return 0;
    if (this.muted || this.gain <= 0) {
      await new Promise<void>((r) => { const t = setTimeout(r, buf.duration * 1000); this.cutLine = () => { clearTimeout(t); r(); }; });
      return buf.duration;
    }
    await playOnLine(ctx, this.master, buf, via, 1.1, (stop) => { this.cutLine = stop; });
    return buf.duration;
  }

  private cutLine: (() => void) | null = null;

  /** Hanging up: the line being spoken stops dead. */
  hangUp(): void { this.cutLine?.(); this.cutLine = null; }

  /** Plays one of the cell phone's synthesized tunes (audio/handset.ts): 'ringtone' or 'text'. */
  tune(name: string): void {
    const ctx = this.ensure();
    if (!ctx || !this.master || this.muted || this.gain <= 0) return;
    playTune(ctx, this.master, name);
  }

  /** A new engine voice for `name`, or null when it can't play (no sound yet, muted, unknown). */
  private voice(name: string): EngineVoice | null {
    const buf = this.buffers.get(name);
    if (!this.ctx || !this.master || !buf || !ENGINES[name] || this.muted) return null;
    return new EngineVoice(this.ctx, this.master, buf, name);
  }

  /** Call every frame with your vehicle's engine voice (or null on foot), its speed as a fraction of
   *  top speed and the throttle (0..1): one loop that runs through the gears. */
  engine(name: string | null, speed: number, throttle: number): void {
    if (this.own && this.own.name !== name) { this.own.stop(); this.own = null; }
    if (!name) return;
    this.own ??= this.voice(name);
    this.own?.set(speed, throttle);
  }

  /** Call every frame with the nearest moving vehicles (at most TRAFFIC.max): their engines, quieter
   *  than yours and fading with distance. Vehicles that drop off the list fade out. */
  trafficEngines(list: TrafficEngine[]): void {
    const keep = new Set(list.map((t) => t.id));
    for (const [id, v] of this.traffic) if (!keep.has(id)) { v.stop(); this.traffic.delete(id); }
    for (const t of list) {
      let v = this.traffic.get(t.id);
      if (!v) { const nv = this.voice(t.name); if (!nv) continue; this.traffic.set(t.id, v = nv); }
      const d = Math.hypot(t.x - this.listenerX, t.y - this.listenerY);
      const near = Math.max(0, 1 - d / TRAFFIC.range);
      v.set(t.speed, t.throttle, TRAFFIC.gain * near * near);
    }
  }

  private skidLoop = new LoopVoice();
  private sirenLoop = new LoopVoice();
  private gushLoop = new LoopVoice();

  /** Call every frame with the hardest slide nearby (k 0..1, render/skids.ts): one looping squeal,
   *  louder and a little higher the harder it slides, fading out as the tires grip again. */
  tyres(k: number, x: number, y: number): void {
    const buf = this.buffers.get('skid');
    if (!this.ctx || !this.master || !buf) return;
    const want = k > 0 && !this.muted ? SKID_GAIN * (0.4 + 0.6 * k) * this.falloff(x, y) : 0;
    this.skidLoop.set(this.ctx, this.master, buf, want, 0.92 + 0.16 * k, 0.04, 0.12);
  }

  /** Something blowing up at a world position, by its kind (protocol BOOM): a molotov's glass and
   *  whoosh, a grenade's crack, or the deep boom. */
  blast(kind: number, x: number, y: number): void {
    if (kind === BOOM.fire) { this.play('glass', x, y); this.play('ignite', x, y); return; }
    if (kind === BOOM.sharp) { this.play('grenade', x, y); this.play('grenade_crack', x, y); return; }
    this.play('boom', x, y);
  }

  /** A tire blowing at a world position: the bang, then the air rushing out. */
  blowout(x: number, y: number): void {
    this.play('tire_pop', x, y);
    this.play('tire_hiss', x, y);
  }

  private rimLoop = new LoopVoice();
  /** Call every frame with the loudest car rolling on its rims nearby (k 0..1 by speed,
   *  render/skids.ts): bare metal grinding on the road, higher the faster it goes. */
  rims(k: number, x: number, y: number): void {
    const buf = this.buffers.get('rim_grind');
    if (!this.ctx || !this.master || !buf) return;
    const want = k > 0 && !this.muted ? RIM_GAIN * (0.35 + 0.65 * k) * this.falloff(x, y) : 0;
    this.rimLoop.set(this.ctx, this.master, buf, want, 0.85 + 0.3 * k, 0.05, 0.2);
  }

  /** Call every frame with the nearest siren (or null): one looping wail that follows it. */
  siren(at: { x: number; y: number } | null): void {
    const buf = this.buffers.get('siren');
    if (!this.ctx || !this.master || !buf) return;
    this.sirenLoop.set(this.ctx, this.master, buf, at && !this.muted ? SIREN_GAIN * this.falloff(at.x, at.y) : 0);
  }

  /** Call every frame with the nearest burst hydrant (or null): the rush of water out of it. */
  gush(at: { x: number; y: number } | null): void {
    const buf = this.buffers.get('hydrant');
    if (!this.ctx || !this.master || !buf) return;
    this.gushLoop.set(this.ctx, this.master, buf, at && !this.muted ? GUSH_GAIN * this.falloff(at.x, at.y) : 0, 1, 0.25, 0.4);
  }

  private cryLoops = [new LoopVoice(), new LoopVoice()];
  /** Call every frame with the nearest crying kids, two at most (game/kidCries.ts): each a quiet loop
   *  of a child crying, one of the three recordings by `v` (a kid's own). */
  cries(at: { x: number; y: number; v: number }[]): void {
    if (!this.ctx || !this.master) return;
    this.cryLoops.forEach((loop, i) => {
      const c = at[i], buf = this.buffers.get(CRIES[c ? c.v % CRIES.length : 0]);
      if (buf) loop.set(this.ctx!, this.master!, buf, c && !this.muted ? CRY_GAIN * this.falloff(c.x, c.y) : 0, 1, 0.3, 0.8);
    });
  }

  /** A kid going down by a parent's body: a scream (one of the two, by `v`). */
  scream(v: number, x: number, y: number): void { this.play(v % 2 ? 'kid_scream_b' : 'kid_scream_a', x, y); }

  private beds = new Map<string, LoopVoice>();
  /** Call every frame with the background beds' gains (audio/ambience.ts): each fades slowly to
   *  its gain; one not loaded yet is fetched the first time it's wanted. It starts the audio itself,
   *  as play() does: on a controller there's no click or key press to start it (the lobby's click
   *  already lets the page make sound). */
  ambience(mix: Map<string, number>): void {
    if (![...mix.values()].some((g) => g > 0) && !this.ctx) return;
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    if (ctx.state === 'suspended') void ctx.resume();
    for (const [name, want] of mix) {
      const buf = this.buffers.get(name);
      if (!buf) { if (want > 0) this.load(name); continue; }
      let v = this.beds.get(name);
      if (!v) this.beds.set(name, v = new LoopVoice());
      v.set(ctx, this.master, buf, this.muted ? 0 : want, 1, 1.5, 2);
    }
  }
}

function safeGet(k: string): string | null {
  try { return localStorage.getItem(k); } catch { return null; }
}
function safeSet(k: string, v: string): void {
  try { localStorage.setItem(k, v); } catch { /* storage unavailable */ }
}
/** A volume setting as a whole number 0–100 (anything unreadable gets the default). */
function percent(v: unknown, dflt: number): number {
  const n = Math.round(Number(v ?? dflt));
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : dflt;
}
