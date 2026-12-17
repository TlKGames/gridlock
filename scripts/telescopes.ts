import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { ITEMS, itemIndex, PEDS, RULES, witnessFaction } from '../src/shared/packs';
import { roofDoors } from '../src/shared/world/roofDoors';
import { onRoof } from '../src/shared/sim/roofWalk';
import { itemCells } from '../src/shared/gearGrid';
import { everything, isGun, newGear } from '../src/server/game/items/gear';
import { quick } from '../src/server/game/items/gearMove';
import { spawnPed } from '../src/server/game/factory';
import { sanitizeCharacter } from '../src/server/characters';
import type { Player } from '../src/server/game/entities';
import type { Tripod } from '../src/shared/optics';

const room = new Room('LENS', RULES.citySeed), w = room.world;
room.stop();
let list: Tripod[] = [];
let progress = {};
const conn = { send(data: string) { const m = JSON.parse(data); if (m.t === "save") progress = m.p; if (m.t === 'optics') list = m.list; }, close() {} };
const character = sanitizeCharacter({ id: 'optic52', universe: 'bayhaven', name: 'Nova', look: {}, created: 1, lastPlayed: 1, cash: 5000, bank: 0, garage: [], felonies: {}, deaths: 0, respect: {} })!;
const player = room.join('Nova', conn, character) as Player;
const visitor = room.join('West', { send() {}, close() {} }) as Player;
room.stop();
const body = w.peds.get(player.pid)!.body;
const pawn = w.city.services.find(p => p.verb === 'pawnshop')!;
const stand = (x: number, y: number, alt = 0, angle = 0) => Object.assign(body, { x, y, alt, angle, vx: 0, vy: 0 });
w.gameMinutes = 720;
stand(pawn.x, pawn.y);
const stock = ITEMS.filter(it => it.optic);
assert.equal(stock.length, 4);
for (const it of stock) {
  const [x, y] = itemCells(itemIndex(it.id));
  assert(it.model?.length && x <= 5 && y <= 4 && it.price! > it.value!);
  console.log(it.name, x, y);
}
player.gear = newGear();
assert.equal(room.items.buy(player, 'item', 'optic_auto', pawn.id), null);
const scopes = (pl: Player) => [...everything(pl.gear)].filter(({t}) => !isGun(t) && ITEMS[t.i].optic);
const u = scopes(player)[0].t.u;
const stash = room.items.stashes.get(player.ownerKey + '|p0');
assert.equal(quick(player.gear, stash, u), null);
assert.equal(scopes(player).length, 0);
room.onMessage(player, { t: 'optic', op: 'set', u });
assert.equal(room.optics.save().length, 0);
assert.equal(quick(player.gear, stash, u), null);
for (const d of roofDoors(w.city)) {
  const a = Math.atan2(d.out.y, d.out.x);
  if (!onRoof(w.statics, d.step.x + d.out.x * 2.15, d.step.y + d.out.y * 2.15, d.h)) continue;
  stand(d.step.x + d.out.x, d.step.y + d.out.y, d.h, a);
  room.onMessage(player, { t: 'optic', op: 'set', u });
  if (list.length) break;
}
assert.equal(list.length, 1);
assert(list[0].mine && list[0].alt > 0.5 && !('owner' in list[0]));
const id = list[0].id;
room.onMessage(player, { t: 'optic', op: 'set', u });
room.onMessage(visitor, { t: 'optic', op: 'pack', id });
assert.equal(room.optics.save().length, 1);
assert.equal(scopes(player).length, 0);
room.movingOut.vacate(player.ownerKey, player.ownerKey + '|p0', w.city.properties[0].lot, 'old place');
assert.equal(scopes(player).length, 0);
assert.equal(room.optics.save().length, 1);
console.log('PASS item purchase, storage, roof support, private ownership, duplicate requests and moving house');
await room.leave(player);
await room.persist();
const back = new Room('LENS', RULES.citySeed, undefined, undefined, undefined, true);
back.stop();
const p = back.join('New name', conn, { ...character, ...progress, name: 'Orbit' }) as Player;
back.stop();
assert.equal(p.ownerKey, player.ownerKey);
assert.equal(scopes(p).length, 0);
assert(list[0].mine);
const recover = () => back.onMessage(p, { t: 'optic', op: 'pack', id: list[0]?.id ?? id });
const bag = p.gear; p.gear = { slots: {}, pockets: [] };
recover(); assert.equal(back.optics.save().length, 1);
p.gear = bag; recover(); recover();
assert.equal(back.optics.save().length, 0);
assert.equal(scopes(p).length, 1);
const w2 = back.world, b = w2.peds.get(p.pid)!.body;
Object.assign(b, { x: pawn.x, y: pawn.y, alt: 0 });
const cash = p.cash;
assert.equal(back.items.buy(p, 'fence', String(scopes(p)[0].t.u), pawn.id), null);
assert.equal(p.cash, cash + ITEMS[itemIndex('optic_auto')].value!);
assert.equal(scopes(p).length, 0);
console.log('PASS save, renamed reconnect, full bag retry, single recovery and resale');
assert.equal(back.items.buy(p, 'item', 'optic_field', pawn.id), null);
const park = w2.city.lots.find(l => l.use === 'park')!.rect;
for (let x = park.x0 + 3; x < park.x1 - 9 && !list.length; x += 2) {
  Object.assign(b, { x, y: park.y0 + 5, angle: 0 });
  if (!w2.statics.raycast(x, b.y, x + 9, b.y, 1.4)) back.onMessage(p, { t: 'optic', op: 'set', u: scopes(p)[0].t.u });
}
assert.equal(list.length, 1);
const arch = PEDS.findIndex(a => witnessFaction(a.faction));
spawnPed(w2, arch, b.x + 8, b.y);
w2.rebuildHashes();
function observe(pitch: number, steps: number) {
  for (let i = 0; i < steps; i++) {
    w2.time += 0.4;
    back.onMessage(p, { t: 'optic', id: list[0].id, op: 'look', yaw: 0, pitch });
  }
}
observe(1, 25); assert.equal(p.wanted, 0);
observe(0, 11); assert.equal(p.wanted, 0);
observe(0, 10); assert.equal(p.wanted, 1);
console.log('PASS park setup, sky privacy, warning window and civilian report');
