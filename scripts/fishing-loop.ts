// New arrival with the standard inventory and wallet. Move between clear
// interaction points and advance the fishing clock without simulating traffic.
// All shopping, equipment, angling and selling go through the room protocol.
import assert from 'node:assert/strict';
import { character } from './players';
import { loadRoom, store } from './saveStore';
import { localEnv } from '../src/server/db/roomStorage';
import { deterministic } from '../src/server/game/determinism';
import { Room } from '../src/server/room';
import { buyerAt, castAt, fishMarkets, inventoryFor, type FishCommand, type FishView, type LineState } from '../src/shared/fishing';
import { CLASSIC_SEED, generationFor } from '../src/shared/landscape';
import { PROPERTIES } from '../src/shared/packs';
import type { S2C } from '../src/shared/protocol';
import { newBody, PED_RADIUS } from '../src/shared/sim/physics';

deterministic();
async function journey(code: string, seed: number) {
  const landscape = seed === CLASSIC_SEED ? undefined : {
    elevation: 20, coast: 50, river: 50, generation: generationFor(seed, {}, 'northeast'),
  };
  const room = new Room(code, CLASSIC_SEED, undefined, 6, undefined, false, { ...localEnv(code), landscape });
  const w = room.world;
  let view: FishView | null = null, line: LineState | undefined, notice = '';
  const who = character('Angler ' + code);
  store.accounts.playerSync(who);
  const player = room.join(who.name, {
    send(raw) {
      const msg = JSON.parse(raw) as S2C;
      if (msg.t === 'msg') notice = msg.text;
      if (msg.t === 'fish') { line = undefined; view = msg.view; }
      if (msg.t === 'line') line = msg.line;
    }, close() {},
  }, who);
  room.stop();
  assert(typeof player !== 'string');
  assert.equal(w.seed, seed);
  const fish = (op: FishCommand['op'], data: Partial<FishCommand> = {}) => room.onMessage(player, { t: 'fish', op, ...data });
  const current = (): FishView => { assert(view, notice); return view; };
  const reel = (): LineState => { assert(line, view?.note || notice); return line; };
  const step = () => { w.time += 0.1; room.fishing.update(); };
  const clear = (x: number, y: number) => !w.map.isWater(x, y) && !w.statics.resolveCircle({ x, y }, PED_RADIUS, 0, true);
  const move = ({ x, y }: { x: number; y: number }) => {
    assert(clear(x, y), 'Blocked interaction point ' + [x, y]);
    Object.assign(w.peds.get(player.pid)!.body, newBody(x, y));
  };
  const wallet = () => player.cash + player.bank;
  const starting = wallet();
  const shop = w.city.properties.find(p => PROPERTIES[p.spec].id === 'bait_tackle');
  const markets = fishMarkets(w.map);
  console.log(seed, 'tackle counter', shop?.counter, 'markets', markets.length, 'starting funds', starting);
  assert(shop?.counter, 'No tackle counter on ' + seed);
  move(shop.counter);
  const tackle = { rod: 0, line: 1, reel: 1, rig: 0, bait: 1, depth: 3 };
  const kit = inventoryFor(tackle);
  const buy = (id: string) => room.onMessage(player, { t: 'buy', kind: 'goods', place: shop.id, id });
  w.gameMinutes = 6 * 60;
  buy(kit[0].id);
  assert.equal(wallet(), starting, 'closed shop charged for a rod');
  w.gameMinutes = 12 * 60;
  for (const item of kit) {
    const before = wallet();
    buy(item.id);
    assert.equal(wallet(), before - item.price, item.name + ' purchase failed. ' + notice);
  }
  fish('setup');
  const rod = current().rods?.find(r => r.model === tackle.rod);
  assert(rod, 'Purchased rod missing from Reel Deal');
  room.onMessage(player, { t: 'item', op: 'equip', u: rod.uid });
  fish('saveRig', { tackle });
  assert.equal(current().hand, tackle.rod);
  assert(current().configured, current().note);
  assert.deepEqual(current().tackle, tackle);
  function pier() {
    for (const r of w.map.decks) {
      for (let x = r.x0 + 0.6; x < r.x1; x++) for (let y = r.y0 + 0.6; y < r.y1; y++) {
        if (!clear(x, y) || buyerAt(w.map, x, y)) continue;
        const target = castAt(w.map, w.statics, x, y);
        if (target?.kind === 'ocean') return { x, y, aim: target.angle };
      }
    }
    throw Error('No clear pier on ' + seed);
  }
  const site = pier();
  move(site);
  fish('cast', { aim: site.aim, power: 0.35 });
  assert.equal(reel().phase, 'waiting');
  for (let i = 0; i < 400 && reel().phase === 'waiting'; i++) step();
  assert.equal(reel().phase, 'bite');
  for (let i = 0; i < 990 && reel().phase !== 'landed'; i++) {
    const tired = reel().energy < 0.31;
    fish('control', { wind: true, lift: i === 0 || tired, drag: tired ? 0.22 : 0.56 });
    step();
  }
  assert.equal(reel().phase, 'landed');
  const landed = reel().fish!;
  assert(landed.price > 0);
  fish('keep');
  assert.equal(current().total, 1, notice);
  assert.equal(current().carried[0]?.id, landed.id);
  const buyer = markets.flatMap(m => m.buyers).find(p => clear(p.x, p.y) && buyerAt(w.map, p.x, p.y));
  assert(buyer, 'No accessible market buyer on ' + seed);
  move(buyer);
  const beforeSale = wallet();
  const sell = () => fish('sell', { id: landed.id });
  sell();
  assert.equal(wallet(), beforeSale, 'buyer paid outside market hours');
  w.gameDay++;
  w.gameMinutes = 6 * 60;
  fish('open');
  assert(current().market);
  sell();
  assert.equal(wallet(), beforeSale + landed.price);
  assert.equal(current().carried.length, 0);
  assert(current().entries[0].sold);
  sell();
  assert.equal(wallet(), beforeSale + landed.price, 'repeat sale paid twice');
  await room.leave(player);
  await room.persist();
  const saved = loadRoom(code, seed)?.profiles[player.ownerKey];
  assert(saved);
  assert.equal(saved.cash + (saved.bank ?? 0), beforeSale + landed.price);
  assert.deepEqual(saved.fishing?.tackle, tackle);
  assert.equal(saved.fishing?.entries[0].id, landed.id);
  assert(saved.fishing?.entries[0].sold);
  console.log('PASS', seed, 'cast', site, 'buyer', buyer, 'gear cost', starting - beforeSale,
    'pounds', landed.pounds, 'sale', landed.price, 'balance', wallet());
}

await journey('PIER', CLASSIC_SEED);
await journey('BAIT', 1168351276);
