// Observe natural boarding in an unmodified room, grouped by feeder and 15 Hz snapshot window.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RULES } from '../src/shared/packs';
import { deterministic } from '../src/server/game/determinism';
import { feederRoute } from '../src/shared/world/busRoute';

const dir = mkdtempSync(join(tmpdir(), 'gridlock-rush-'));
process.env.GRIDLOCK_DATA = dir;
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
const { Room } = await import('../src/server/room');
deterministic();
const start = Number(process.argv[2] ?? 6), seed = Number(process.argv[3] ?? RULES.citySeed);
const room = new Room('RUSH', seed), w = room.world;
w.gameMinutes = start * 60;
const pl = room.join('Observer', { send() {}, close() {} });
assert(typeof pl !== 'string');
room.stop();
pl.god = true;
const stop = feederRoute(w.city)!.stops[0];
Object.assign(w.peds.get(pl.pid)!.body, { x: stop.x, y: stop.y });
const seated = new Map<number, Set<number>>(), visits = new Map<number, number>();
const groups: Record<number, number> = {};
let total = 0, dwells = 0;
for (let frame = 0; frame < 4 * 60 * 15 / RULES.gameMinutesPerSecond; frame++) {
  room.tick(); room.tick();
  for (const bus of w.vehicles.values()) {
    if (!bus.feeder) continue;
    const current = new Set(bus.seats.slice(1).filter(Boolean));
    const count = [...current].filter(id => !seated.get(bus.id)?.has(id)).length;
    seated.set(bus.id, current);
    if (bus.feeder.dwell > 0 && visits.get(bus.id) !== bus.feeder.next) {
      dwells++; visits.set(bus.id, bus.feeder.next);
    }
    if (count) {
      groups[count] = (groups[count] ?? 0) + 1;
      total += count;
    }
  }
}
console.log({ seed, start, end: w.gameMinutes, dwells, total, groups });
