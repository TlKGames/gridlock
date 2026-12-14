import assert from 'node:assert/strict';
import type { Room } from '../src/server/room';
import type { Vehicle } from '../src/server/game/entities';
import { obbVsObb } from '../src/shared/sim/dynamic';
import { PED_RADIUS } from '../src/shared/sim/physics';
import { obbVsCircle } from '../src/shared/world/shapes';

const shape = (v: Vehicle) => ({ ...v.body, hl: v.spec.length / 2, hw: v.spec.width / 2 });
export function observers(room: Room) {
  const w = room.world;
  const spots = [[0.5, 0.42], [0.3, 0.42], [0.55, 0.22], [0.74, 0.3]];
  for (const [i, [u, v]] of spots.entries()) {
    const pl = room.join('watch' + i, { send() {}, close() {} });
    if (typeof pl === 'string') throw Error(pl);
    const p = w.peds.get(pl.pid)!;
    const b = w.map.blockAt(u * 2048, v * 2048) ?? w.city.blocks[0];
    p.body.x = b.rect.x0 + 1; p.body.y = b.rect.y0 + 1;
  }
  room.stop();
}

export function checkSpace(w: Room['world'], v: Vehicle) {
  const b = v.body;
  const box = shape(v);
  w.vehiclesNear(b.x, b.y, 20, o => {
    if (o !== v) assert(!obbVsObb(box, shape(o)), 'contact ' + [v.id, o.id, w.time]);
  });
  w.pedsNear(b.x, b.y, 8, p => {
    if (!p.vehicle && !p.dead) assert(!obbVsCircle(b.x, b.y, Math.cos(b.angle), Math.sin(b.angle),
      box.hl, box.hw, { x: p.body.x, y: p.body.y, r: PED_RADIUS }), 'pedestrian contact ' + [v.id, p.id, w.time]);
  });
}
