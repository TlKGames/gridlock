// The housing market (server game/housing.ts): a home whose household has died out goes up for sale
// priced by district and size, a family moves in, a player buys one on the phone, starts there,
// sells it back, and it all survives a reload. `npx tsx scripts/housing.ts`
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const dir = mkdtempSync(join(tmpdir(), 'gridlock-homes-'));
process.env.GRIDLOCK_DATA = dir;
const { Room } = await import('../src/server/room');
const { RULES, ZONES } = await import('../src/shared/packs');
const { homeArea, homePrice } = await import('../src/server/game/housing');
const { inspectBuilding } = await import('../src/server/game/inspection');
try {
  const room = new Room('HOME', RULES.citySeed);
  room.stop();
  const { census } = room, w = room.world, market = room.housing!;
  const hour = () => { w.gameMinutes += 60; if (w.gameMinutes >= 1440) { w.gameMinutes -= 1440; w.gameDay++; } market.update(); };
  market.update();
  // A new city has a few homes on the market: empty, priced, across districts, houses and apartments.
  const market0 = census.households.filter(h => w.city.lots[h.lot].property === undefined), seeded = market0.filter(h => h.sale || h.let);
  const share = seeded.length / market0.length, lets = seeded.filter(h => h.let).length / seeded.length;
  assert.ok(share > 0.025 && share < 0.06, `about ${RULES.homeVacancy * 100}% listed at the start (${(share * 100).toFixed(1)}%)`);
  assert.ok(Math.abs(lets - RULES.listings.rent.share) < 0.15, `some for rent, the rest for sale (${(lets * 100).toFixed(0)}% for rent)`);
  // From here on every home's put up for sale.
  Object.assign(RULES.listings.rent, { share: 0 });
  assert.ok(seeded.every(h => !census.residents.some(r => r.household === h.id)), 'nobody lives in them');
  assert.ok(new Set(seeded.map(h => w.city.lots[h.lot].zone)).size >= 3, 'in several districts');
  assert.ok(seeded.some(h => w.city.lots[h.lot].building?.kind === 'house') && seeded.some(h => w.city.lots[h.lot].building?.kind !== 'house'), 'houses and apartments');
  // With the market thin, families move out of town and their homes come up.
  for (const h of seeded) { delete h.sale; delete h.let; }
  for (let i = 0; i < 24; i++) hour();
  const movedOut = market0.filter(h => h.sale && census.residents.some(r => r.household === h.id && r.moved));
  assert.ok(movedOut.length > 0 && movedOut.every(h => census.residents.filter(r => r.household === h.id).every(r => r.deceased && r.moved && r.mourned)), 'a family moved away, home listed');
  console.log(`${seeded.length} of ${market0.length} homes listed at the start; ${movedOut.length} families moved out in a thin day's market.`);
  for (const h of seeded) if (!census.residents.some(r => r.household === h.id && !r.deceased)) h.sale ??= { price: homePrice(w.city, census, h), since: 0 };
  // Families buy at the busy rate from here on (a listing sells in a day or so).
  Object.assign(RULES, { homeSaleQuietPerHour: RULES.homeSalePerHour });
  // Prices follow the district and the floor.
  const priced = census.households.slice(0, 400).map(h => ({ h, rate: homePrice(w.city, census, h) / homeArea(w.city, census, h) }));
  const rateOf = (zone: string) => priced.find(p => ZONES[w.city.lots[p.h.lot].zone].id === zone)?.rate;
  const [top, low] = [rateOf('downtown') ?? rateOf('midtown'), rateOf('projects') ?? rateOf('barrio')];
  if (top && low) assert.ok(top > low * 2, 'an expensive district costs more a square meter');
  // A household dies out: its home is listed after the wait, then a family buys it.
  const members = (id: number) => census.residents.filter(r => r.household === id && !r.deceased);
  const pick = () => census.households.find(h => !h.gone && !h.sale && !h.owner && w.city.lots[h.lot].property === undefined &&
    members(h.id).length && members(h.id).every(r => !r.job?.role))!;
  const empty = pick();
  // Prepare a complete occupancy scan, then invalidate it before the hour.
  for (let i = 0; i < 30; i++) market.update();
  assert.equal(empty.emptySince, undefined);
  for (const r of members(empty.id)) r.deceased = true;
  for (let i = 0; i <= RULES.homeVacantHours && !empty.sale; i++) hour();
  assert.ok(empty.sale && empty.sale.price === market.asking(empty), 'listed at its Sellestimate once nobody lives there');
  for (let i = 0; i < 600 && !empty.gone; i++) hour();
  assert.ok(empty.gone, 'a family buys it');
  const movedIn = census.households.find(h => !h.gone && h.lot === empty.lot && h.unit === empty.unit)!;
  const family = members(movedIn.id);
  assert.ok(movedIn.surname && family.length && family.every(r => r.identity?.name), 'the new family has names');
  const observer = { body: { x: w.city.lots[empty.lot].door?.x ?? 0, y: w.city.lots[empty.lot].door?.y ?? 0 }, vehicle: 0 };
  const info = inspectBuilding(w, census, empty.lot, observer as never, () => undefined)!;
  assert.ok(info.rows.some(([, v]) => family.some(r => v.includes(r.identity!.name))), 'inspection lists the new family');
  // A player buys a listed home on the phone, starts there and sells it back.
  const sent: { t: string; list?: { key: string; mine?: boolean }[] }[] = [];
  const conn = { send: (s: string) => sent.push(JSON.parse(s)), close() {} };
  let pl = room.join('Buyer', conn);
  room.stop();
  if (typeof pl === 'string') throw Error(pl);
  const forSale = pick();
  for (const r of members(forSale.id)) r.deceased = true;
  for (let i = 0; i <= RULES.homeVacantHours && !forSale.sale; i++) hour();
  const price = forSale.sale!.price;
  pl.bank = price; pl.cash = 1000;
  room.onMessage(pl, { t: 'sellow', op: 'buy', key: 'home:' + forSale.id });
  const mine = census.households.find(h => !h.gone && h.lot === forSale.lot && h.unit === forSale.unit)!;
  assert.equal(mine.owner, pl.ownerKey, 'bought');
  assert.equal(pl.bank, 0); assert.equal(pl.cash, 1000);
  const homes = sent.filter(m => m.t === 'sellow').at(-1)!;
  assert.ok(homes.list!.some(h => h.key === 'home:' + mine.id && h.mine), 'the phone shows it as yours');
  room.persist();
  room.leave(pl);
  const again = new Room('HOME', RULES.citySeed);
  again.stop();
  pl = again.join('Buyer', conn);
  again.stop();
  if (typeof pl === 'string') throw Error(pl);
  const city = again.world.city, at = again.world.peds.get(pl.pid)!.body;
  const door = city.interiors.find(i => i.place.lot === mine.lot && (i.layout === 'home' || i.layout === 'flats'))?.place ?? city.lots[mine.lot].door;
  assert(door, 'expected a residential entrance');
  assert.ok(Math.hypot(at.x - door.x, at.y - door.y) < 2, 'a player with a home starts there');
  again.onMessage(pl, { t: 'sellow', op: 'sell', key: 'home:' + mine.id });
  const sold = again.census.households[mine.id - 1];
  assert.ok(!sold.owner && sold.sale, 'sold back to the market');
  assert.equal(pl.bank, Math.round(sold.sale!.price * RULES.homeSellBack));
  console.log(`Listed at $${price.toLocaleString('en-US')}; a family moved in, a player bought, started at home and sold back.`);
} finally { rmSync(dir, { recursive: true, force: true }); }
