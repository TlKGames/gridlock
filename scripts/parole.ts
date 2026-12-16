import assert from 'node:assert/strict';
import { passFor, settled, store } from './saveStore';
import { Room } from '../src/server/room';
import { sanitizeCharacter } from '../src/server/characters';
import { bust, processPlayers } from '../src/server/game/systems/players';
import { courthouse } from '../src/server/game/systems/fines';
import { appointment, review, supervisionView } from '../src/server/game/systems/parole';
import { carried, stowItem } from '../src/server/game/items/gear';
import { saveGear } from '../src/server/game/items/gearSave';
import { RULES, UNIVERSE, itemIndex } from '../src/shared/packs';
import { GAME_DAY_MS } from '../src/shared/hardcore';
import type { S2C } from '../src/shared/protocol';

const real = Date.now;
let now = real();
Date.now = () => now;
async function scenario(code: string) {
  const account = await store.createAccount();
  const card = sanitizeCharacter({ id: 'case15' + code, name: 'Morgan ' + code, universe: UNIVERSE.id, cash: 250, bank: 150000,
    created: 1, lastPlayed: 1, garage: [], felonies: {}, crimes: {}, deaths: 0, respect: {}, rules: { jailTime: true } })!;
  assert.equal(typeof await store.createCharacter(account.id, card), 'object');
  assert(await store.holdCharacter(card.id));
  const messages: S2C[] = [];
  const conn = { send(raw: string) { messages.push(JSON.parse(raw)); }, close() {} };
  const start = () => {
    const room = new Room(code, RULES.citySeed);
    const pl = room.join(card.name, conn, card, passFor(card.id, code));
    room.stop();
    if (typeof pl === 'string') throw Error(pl);
    const w = room.world, court = courthouse(w)!;
    assert(court?.counter);
    return { room, pl, w, court };
  };
  let { room, pl, w, court } = start();
  const restart = async (away = 0) => {
    await room.leave(pl);
    await settled();
    now += away;
    const saved = await store.ownedCharacter(account.id, card.id);
    assert(saved);
    Object.assign(card, saved);
    ({ room, pl, w, court } = start());
  };
  const serve = () => room['serveTime']();
  const fate = () => pl.hard!.kept!;
  const ped = () => w.peds.get(pl.pid)!;
  const add = (id: string) => assert.equal(stowItem(carried(pl.gear), itemIndex(id), 1, { bought: true }), 1);
  const arrest = () => {
    pl.wanted = 5;
    pl.reports = 2;
    pl.pending = { robbery: 1 };
    bust(w, pl, ped());
    pl.respawnT = 0;
    processPlayers(w, 1 / 30);
    assert(pl.jailed);
  };
  const visit = (id: string, place = court.id) => room.onMessage(pl, { t: 'buy', kind: 'parole', id, place });
  const counter = () => Object.assign(ped().body, court.counter);
  const elapse = (seconds: number) => {
    w.time += seconds;
    now += seconds * 1000;
    const minutes = w.gameMinutes + seconds * RULES.gameMinutesPerSecond;
    w.gameDay += Math.floor(minutes / 1440);
    w.gameMinutes = minutes % 1440;
    serve();
  };
  const releases = () => messages.filter(m => m.t === 'fate' && !m.fate?.jail).length;
  w.gameMinutes = 540;
  add('watch');
  const kit = saveGear(pl.gear);
  arrest();
  const until = fate().jail!.until;
  assert.equal(until, now + 6 * GAME_DAY_MS);
  w.settings.bail = false;
  if (code === 'GEAR') {
    add('wallet');
    w.onGear(pl);
    assert.equal(fate().jail!.conduct?.denied, 'Contraband');
  }
  elapse(GAME_DAY_MS / 1000);
  assert(!fate().parole);
  room.onMessage(pl, { t: 'buy', kind: 'trial', id: pl.hearing!.id, place: -1 });
  assert.equal(pl.hearing!.status, 'convicted');
  assert.equal(fate().terms, 1);
  if (code === 'JAIL') {
    room.onMessage(pl, { t: 'breakout', tile: -1, revision: 0 });
    assert.equal(fate().jail!.conduct?.denied, 'Breakout attempt');
  }
  if (code === 'HURT') {
    const victim = [...w.peds.values()].find(p => !p.player)!;
    assert(victim);
    w.onHurt(victim, ped());
    assert.equal(fate().jail!.conduct?.denied, 'Misconduct');
  }
  if (['HURT', 'JAIL', 'GEAR'].includes(code)) {
    await restart();
    assert(fate().jail?.conduct?.denied);
    elapse(2 * GAME_DAY_MS / 1000);
    assert(pl.jailed && !fate().parole);
  } else {
    const required = fate().jail!.conduct!.required;
    assert.equal(required, 3 * GAME_DAY_MS / 1000);
    elapse(required - GAME_DAY_MS / 1000 - 1);
    assert(pl.jailed);
    await restart(5000);
    assert.equal(fate().jail!.conduct!.served, required - 1);
    serve();
    assert(pl.jailed);
    const before = releases();
    elapse(1);
    serve();
    assert.equal(releases(), before + 1);
    assert.equal(Boolean(pl.jailed), false);
    assert.deepEqual(saveGear(pl.gear), kit);
    assert.equal(fate().parole?.until, until);
    const first = fate().parole!.next!;
    assert(first.open && first.place === court.id);
    const other = supervisionView(fate().parole, 'AWAY')!;
    assert.equal(other.next!.open, false);
    assert(!('sentence' in other));
    if (code === 'DROP') {
      bust(w, pl, ped());
      await restart();
      assert(!fate().parole);
    } else if (code === 'BACK') {
      arrest();
      assert(!fate().parole);
    } else {
      await restart();
      assert(card.courtNotice?.includes('Parole'));
      assert.deepEqual(fate().parole!.next, first);
      visit(first.id);
      counter();
      visit(first.id, -1);
      visit('stale');
      assert.equal(fate().parole!.visits, 0);
      visit(first.id);
      visit(first.id);
      assert.equal(fate().parole!.visits, 1);
      const second = fate().parole!.next!;
      assert(second.id !== first.id && !second.open);
      await restart();
      counter();
      visit(first.id);
      visit(second.id);
      assert.deepEqual(fate().parole!.next, second);
      assert.equal(fate().parole!.visits, 1);
      assert.deepEqual(saveGear(pl.gear), kit);
      if (code === 'GOOD') {
        for (let n = 1; n <= 2; n++) {
          elapse(GAME_DAY_MS / 1000);
          counter();
          visit(fate().parole!.next!.id);
          assert.equal(fate().parole?.visits, n + 1);
        }
        assert(!fate().parole?.next);
        const count = releases();
        now = until;
        serve();
        assert(!fate().parole && !pl.jailed);
        assert.equal(releases(), count);
        assert.deepEqual(saveGear(pl.gear), kit);
        await restart();
        assert(!card.courtNotice && !fate().parole);
        console.log('PASS earned release, replay protection, three visits, clean completion and restarts');
        return;
      }
      w.gameDay = second.day;
      w.gameMinutes = 1020;
      await restart();
      visit(second.id);
    }
    assert(!fate().parole);
    assert.equal(fate().jail?.conduct?.denied, 'Parole revoked');
    assert.equal(fate().jail?.until, until);
    assert.deepEqual(saveGear(pl.jailed!.custody), kit);
    await restart();
    serve();
    assert(fate().jail && !fate().parole);
    assert.equal(pl.jailed?.bail, undefined);
  }
  const count = releases();
  now = until;
  serve();
  serve();
  assert.equal(releases(), count + 1);
  assert(!pl.jailed && !fate().jail);
  assert.deepEqual(saveGear(pl.gear), kit);
  console.log('PASS', code, 'original deadline and inventory restored exactly once');
}

try {
  assert(review(6, 2, undefined, 0).required > review(6, 0).required);
  assert.equal(review(6, 2, undefined, 0.9).denied, 'Prior sentences');
  const room = new Room('TEST', RULES.citySeed);
  room.stop();
  const w = room.world;
  w.gameMinutes = 901;
  assert.equal(appointment(w, now + GAME_DAY_MS * 2)?.day, w.gameDay + 1);
  assert(!appointment(w, now + 1000));
  w.city.services = w.city.services.filter(s => s.verb !== 'court');
  assert(!appointment(w, now + GAME_DAY_MS * 2));
  for (const code of ['GOOD', 'MISS', 'BACK', 'DROP', 'JAIL', 'HURT', 'GEAR']) await scenario(code);
} finally { Date.now = real; }
