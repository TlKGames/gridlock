// A casualty in a farmhouse used to interrupt every dispatch pass on this seed.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as pathJoin } from 'node:path';
const dir = mkdtempSync(pathJoin(tmpdir(), 'gridlock-medics-'));
process.env.GRIDLOCK_DATA = dir;
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
const { Room } = await import('../src/server/room');
const { killPed } = await import('../src/server/game/combat/damage');
const { TICK_HZ } = await import('../src/shared/protocol');
const { RULES } = await import('../src/shared/packs');
const { devTeleport } = await import('../src/server/game/systems/ways');
const { deterministic } = await import('../src/server/game/determinism');
deterministic();
const room = new Room('FARM', 1337);
room.stop();
const w = room.world;
const pl = room.join('Witness', { send: () => {}, close: () => {} });
if (typeof pl === 'string') throw new Error(pl);

const house = w.city.interiors.find(i => i.place.lot === 28 && i.layout === 'home')!;
const { x0, x1, y0, y1 } = house.room;
const x = (x0 + x1) / 2, y = (y0 + y1) / 2;

devTeleport(w, pl, x, y);
let seq = 0;
const tick = () => {
  pl.queue.push([++seq, 0, 0, 0, 0, 0, 0, -1]);
  room.tick();
};
for (let k = 0; k < 3 * TICK_HZ; k++) tick();
const victim = [...w.peds.values()].find(p => p.resident && !p.dead && !p.player && !p.vehicle && !p.duty && !p.persistent)!;
Object.assign(victim.body, { x: x + 1, y, vx: 0, vy: 0 });
killPed(w, victim, null);
victim.deadT = 4;
victim.badlyHurt = false; // Require an on-site revival, independent of the random injury roll.
let responder = 0;
const previous = w.onRevived;
w.onRevived = (body, by) => {
  if (body === victim) responder = by.id;
  previous(body, by);
};
const assigned = new Set<number>();
let elapsed = 0;
while (!victim.revived && elapsed < RULES.revive.window * TICK_HZ) {
  tick();
  elapsed++;
  for (const s of w.squads.values()) {
    if (s.key !== 'medic' || !s.incident) continue;
    if (Math.hypot(s.incident.x - x - 1, s.incident.y - y) < 1) {
      for (const id of s.members) assigned.add(id);
    }
  }
}
room.stop();
assert.ok(assigned.size, 'ambulance dispatched to the farmhouse');
assert.ok(assigned.has(responder) && !victim.dead, 'assigned paramedic revived the resident inside');
console.log(`Farmhouse resident revived after ${(elapsed / TICK_HZ).toFixed(1)} s`);
