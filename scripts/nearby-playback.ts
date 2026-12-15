// Compare delayed and contact-biased playback on the same 15 Hz stream at 60 Hz.
import assert from 'node:assert/strict';
import { EntityStore } from '../src/client/net/entities';
import { obstacleLead, vehicleObstacles } from '../src/client/game/obstacles';
import { vehicleIndex } from '../src/shared/packs';
import { EK } from '../src/shared/protocol';

const sedan = vehicleIndex('sedan'), frameMs = 1000 / 60;
type Scenario = { lag?: number; jitter?: boolean; hold?: number; pause?: number; maxSlow?: number };
const scenarios: Scenario[] = [
  { lag: 4 }, { lag: 100 }, { jitter: true },
  { hold: 300 }, { hold: 750, maxSlow: 11 }, { hold: 1200, maxSlow: 38 },
  { pause: 250 }, { pause: 800 }, { pause: 800, hold: 750 },
  // Recreate the two first-drive frame intervals independently of their shader cause.
  { pause: 576.1 - frameMs }, { pause: 575.2 - frameMs },
  // Extra cases where the delivery gap outlasts the render pause.
  { pause: 250, hold: 750, maxSlow: 18 }, { pause: 800, hold: 1200, maxSlow: 23 },
];
let clock = 0;
function run({ lag = 4, jitter = false, hold = 0, pause = 0 }: Scenario,
  mode: 'ordinary' | 'near' | 'handoff', turn = false) {
  const store = new EntityStore(), speed = 15, radius = 45;
  const pose = (t: number) => {
    const d = speed * t / 1000, a = turn ? d / radius : 0;
    return { x: 100 + (turn ? radius * Math.sin(a) : d), y: 100 + radius * (1 - Math.cos(a)), a };
  };
  let arrival = 0;
  const packets = Array.from({ length: 210 }, (_, i) => {
    const t = i * 1000 / 15;
    arrival = Math.max(arrival, t + (jitter ? 55 + 39 * Math.sin(i * 17) : lag));
    if (arrival >= 6000 && arrival < 6000 + hold) arrival = 6000 + hold;
    return { t, arrival };
  });
  let lastX = 0, lastY = 0, lastAt = 0, step = 0, slow = 0, longest = 0, peak = 0, min = Infinity;
  const skipped = Math.floor(pause / frameMs), resume = 361 + skipped;
  for (let frame = 0; frame < 780; frame++) {
    const now = frame * frameMs + (frame >= resume ? pause - skipped * frameMs : 0);
    while (packets.length && packets[0].arrival <= now) {
      const { arrival, t } = packets.shift()!, { x, y, a } = pose(t);
      clock = arrival;
      store.ingest(t, [[2, EK.Veh, sedan, x, y, a, 0, 0, 0, 0, 0, a]], []);
    }
    if (!store.all.size || (frame > 360 && frame < resume)) continue;
    clock = now;
    const p = pose(now), distance = mode === 'handoff' ? Math.min(60, Math.abs(now - 6000) / 14) : 1;
    store.update(now, mode === 'ordinary' ? undefined : { x: p.x, y: p.y + distance, vid: 1, leadMs: obstacleLead(110, store.delay) * 1000 });
    const e = store.all.get(2)!;
    const at = store.renderTime + (e.leadMs ?? 0);
    if (frame > 180) {
      const dx = e.x - lastX, dy = e.y - lastY;
      const along = dx * Math.cos(e.angle) + dy * Math.sin(e.angle);
      if (frame === resume) step = Math.hypot(dx, dy);
      min = Math.min(min, along);
      slow = along < 0.025 ? slow + 1 : 0;
      longest = Math.max(longest, slow);
      if (!pause || frame !== resume) peak = Math.max(peak, along / 0.25);
      assert(at >= lastAt - 1e-6);
      const box = vehicleObstacles(store, e.x, e.y, 1, false)[0];
      assert(box.x === e.x && box.y === e.y && box.angle === e.angle);
    }
    lastX = e.x; lastY = e.y; lastAt = at;
  }
  return { step, longest, min, peak };
}

const real = Object.getOwnPropertyDescriptor(performance, 'now');
Object.defineProperty(performance, 'now', { configurable: true, value: () => clock });
try {
  for (const turn of [false, true]) for (const scenario of scenarios) {
    const { hold = 0, pause = 0 } = scenario;
    const ordinary = run(scenario, 'ordinary', turn);
    for (const mode of ['near', 'handoff'] as const) {
      const result = run(scenario, mode, turn);
      const label = JSON.stringify({ ...scenario, mode, turn });
      assert(result.min >= -1e-6, 'backwards movement ' + label);
      if (pause && hold <= pause) {
        // A turning car samples a slightly different chord at the contact lead.
        assert(Math.abs(result.step - ordinary.step) < (turn ? 0.02 : 0.001), 'extra advance ' + label);
        if (!hold && !turn) assert(Math.abs(result.step - (pause + frameMs) * 0.015) < 0.001, label);
      }
      // Delivery starvation can slow the glide. A render pause alone cannot.
      const maxSlow = scenario.maxSlow ?? 0;
      assert(result.longest <= maxSlow, 'extra hold ' + label);
      assert(result.peak < Math.max(1.42, ordinary.peak + 0.01), 'catch-up spike ' + label);
      if (mode === 'near' && pause) console.log(label, result.step.toFixed(3), 'm, slow frames', result.longest);
    }
  }
  // A stop inside a missed stretch should not project the last speed past the stop.
  for (const nearby of [false, true]) {
    const braking = new EntityStore();
    for (let i = 0; i <= 140; i++) {
      clock = i * frameMs;
      if (i % 4 === 0) {
        const x = 100 + Math.min(i, 72) * 0.25;
        braking.ingest(clock, [[2, EK.Veh, sedan, x, 100, 0, 0, 0, 0, 0, 0, 0]], []);
      }
      if (i > 60 && i < 109) continue;
      braking.update(clock, nearby ? { x: 115, y: 101, vid: 1, leadMs: 200 } : undefined);
      if (i >= 109) assert.equal(braking.all.get(2)!.x, 118);
    }
  }
  // Consecutive slow frames must not leave a permanently stale distance bias.
  const store = new EntityStore();
  for (let i = 0; i < 80; i++) {
    clock = i * 125;
    store.ingest(clock, [[2, EK.Veh, sedan, 100, 100, 0, 0, 0, 0, 0, 0, 0]], []);
    store.update(clock, { x: i >= 10 && i < 40 ? 101 : 180, y: 100, vid: 1, leadMs: 200 });
    if (i === 39) assert((store.all.get(2)!.leadMs ?? 0) > 100);
    if (i === 79) assert.equal(store.all.get(2)!.leadMs, 0);
  }
  console.log('Straight and turning playback, distance handoff, contact poses and sustained 8 fps passed');
} finally {
  if (real) Object.defineProperty(performance, 'now', real);
  else Reflect.deleteProperty(performance, 'now');
}
