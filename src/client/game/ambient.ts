// Per-frame ambience: traffic-signal glows synced to the server clock, the nearest siren's sound and
// your own vehicle's engine.
import { PEDS, VEHICLES } from '../../shared/packs';
import { VF } from '../../shared/protocol';
import { TRAFFIC } from '../audio/engines';
import type { Sound, TrafficEngine } from '../audio/sound';
import type { VendorMusic } from '../audio/vendorMusic';
import type { VendorSong } from '../../shared/packs/types';
import type { EntityStore } from '../net/entities';
import type { ParticleLayer } from '../render/particles';
import type { StreetProps } from '../render/streetProps';

type View = { x0: number; y0: number; x1: number; y1: number };

export function signalGlows(props: StreetProps, store: EntityStore, glow: ParticleLayer, gloom: number, night: number, vr: View): void {
  const t = store.serverNow() / 1000;
  // Set the signal phase in all views; the overhead view also paints a glow on each lit lens.
  for (const s of props.updateSignals(t, vr, gloom, night)) {
    const [r, g, b] = s.state === 2 ? [0.2, 1, 0.55] : s.state === 1 ? [1, 0.65, 0.1] : [1, 0.15, 0.1];
    glow.put(s.x, s.y, s.z, 0.9 + gloom * 1.3, 1, 0, r, g, b, 0.4 + gloom * 0.45);
  }
}

const LAW = new Set(PEDS.map((p, i) => (p.behaviour === 'police' || p.behaviour === 'military' ? i : -1)).filter((i) => i >= 0));
const LAW_RIDE = new Set(VEHICLES.map((v, i) => (v.roles.some((r) => r.startsWith('police') || r.startsWith('military')) ? i : -1)).filter((i) => i >= 0));

/** Police and military in view (on foot and alive, or driving a law vehicle), for the radar. */
export function lawUnits(store: EntityStore): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (const e of store.all.values()) {
    if ((e.kind === 0 && LAW.has(e.data[2]) && !(e.data[6] & 1)) || (e.kind === 1 && LAW_RIDE.has(e.data[2]) && e.data[7] & VF.driven)) out.push(e);
  }
  return out;
}

export function nearestSiren(store: EntityStore, me: { x: number; y: number } | null, sound: Sound): void {
  let best: { x: number; y: number } | null = null, bd = 90;
  if (me) {
    for (const e of store.all.values()) {
      if (e.kind !== 1 || !(e.data[7] & VF.siren)) continue;
      const d = Math.hypot(e.x - me.x, e.y - me.y);
      if (d < bd) { bd = d; best = e; }
    }
  }
  sound.siren(best);
}

/** The nearest van with its music on (VF.tune), and the song it plays (one per van, VehicleSpec.songs). */
export function nearestVendor(store: EntityStore, me: { x: number; y: number } | null, music: VendorMusic): void {
  let best: { x: number; y: number; song: VendorSong } | null = null, bd = 90;
  if (me) {
    for (const e of store.all.values()) {
      if (e.kind !== 1 || !(e.data[7] & VF.tune)) continue;
      const songs = VEHICLES[e.data[2]]?.songs;
      const d = Math.hypot(e.x - me.x, e.y - me.y);
      if (songs?.length && d < bd) { bd = d; best = { x: e.x, y: e.y, song: songs[e.id % songs.length] }; }
    }
  }
  music.update(best);
}

/** Per traffic vehicle: last position, smoothed speed (m/s) and throttle, to drive its engine. */
const motion = new Map<number, { x: number; y: number; speed: number; throttle: number; seen: number }>();
let frame = 0;
/** The nearest few moving, driven vehicles get engine sounds (sound.ts / engines.ts TRAFFIC). */
export function trafficEngines(store: EntityStore, own: { x: number; y: number; vid: number } | null, sound: Sound, dt: number): void {
  frame++;
  const near: TrafficEngine[] = [];
  if (own && dt > 0) {
    for (const e of store.all.values()) {
      if (e.kind !== 1 || e.id === own.vid || e.data[7] & VF.stalled || !(e.data[7] & VF.driven)) continue;
      const d = Math.hypot(e.x - own.x, e.y - own.y);
      if (d > TRAFFIC.range + 10) { motion.delete(e.id); continue; }
      const m = motion.get(e.id) ?? { x: e.x, y: e.y, speed: 0, throttle: 0, seen: frame };
      const v = Math.hypot(e.x - m.x, e.y - m.y) / dt;
      const k = Math.min(1, dt * 5);
      const gaining = Math.max(0, Math.min(1, (v - m.speed) / dt / 4));
      m.throttle += (gaining - m.throttle) * k;
      m.speed += (v - m.speed) * k;
      m.x = e.x; m.y = e.y; m.seen = frame;
      motion.set(e.id, m);
      const spec = VEHICLES[e.data[2]];
      if (!spec?.engine || d > TRAFFIC.range || m.speed < 0.8) continue; // cars waiting in line and parked ones stay quiet
      near.push({ id: e.id, name: spec.engine, x: e.x, y: e.y, speed: m.speed / spec.maxSpeed, throttle: m.throttle });
    }
  }
  for (const [id, m] of motion) if (m.seen !== frame) motion.delete(id);
  near.sort((a, b) => Math.hypot(a.x - own!.x, a.y - own!.y) - Math.hypot(b.x - own!.x, b.y - own!.y));
  sound.trafficEngines(near.slice(0, TRAFFIC.max));
}

let lastSpeed = 0, throttle = 0;
/** Your vehicle's engine: its speed against its top speed picks the gear and revs; the throttle is
 *  read from how hard it's gaining speed (smoothed). On foot, or with no engine voice, it's silent. */
export function ownEngine(store: EntityStore, own: { vid: number; vx: number; vy: number } | null, sound: Sound, dt: number): void {
  const spec = own?.vid ? VEHICLES[store.all.get(own.vid)?.data[2] ?? -1] : undefined;
  if (!own || !spec?.engine || (store.all.get(own.vid)!.data[7] & VF.stalled)) { sound.engine(null, 0, 0); lastSpeed = 0; throttle = 0; return; }
  const speed = Math.hypot(own.vx, own.vy);
  const gaining = dt > 0 ? Math.max(0, Math.min(1, (speed - lastSpeed) / dt / (spec.accel * 0.5))) : 0;
  throttle += (gaining - throttle) * Math.min(1, dt * 6);
  lastSpeed = speed;
  sound.engine(spec.engine, speed / spec.maxSpeed, throttle);
}
