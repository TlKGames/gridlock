// Short quay and inland towns must offer both ends of the fishing trade.
import assert from 'node:assert/strict';
import { generationFor } from '../src/shared/landscape';
import { PROPERTIES, ZONES } from '../src/shared/packs';
import { buyerAt, fishMarkets } from '../src/shared/fishing';
import { PED_RADIUS } from '../src/shared/sim/physics';
import { CityMap, generateCity } from '../src/shared/world/city';
import { StaticWorld } from '../src/shared/world/collision';
import { harbourCrew } from '../src/shared/world/harbourCrew';

for (const [seed, region, elevation, coast, river, legacy] of [
  [1168351276, 'northeast', 20, 50, 50, true],
  [1168351276, 'northeast', 20, 50, 50],
  [1731738317, 'southeast', 0, 50, 50],
  [2229438459, 'gulf', 20, 100, 0],
  [2370998849, 'southwest', 100, 50, 50],
  [2374967751, 'northwest', 20, 0, 100],
  [2951478210, 'plains', 20, 50, 50],
  [4082213926, 'southwest', 20, 100, 0],
] as const) {
  const generation = generationFor(seed, {}, region)!;
  if (legacy) generation.version = 7;
  const city = generateCity(seed, {landscape: {generation, elevation, coast, river}});
  const map = new CityMap(city), world = new StaticWorld(city, true, map);
  const clear = (p: {x: number; y: number}) =>
    !map.isWater(p.x, p.y) && !world.resolveCircle({...p}, PED_RADIUS, 0, true);
  const shops = city.properties.filter(p => PROPERTIES[p.spec].id === 'bait_tackle');
  assert.equal(shops.length, 1, 'tackle supplier ' + seed);
  const shop = shops[0], lot = city.lots[shop.lot];
  assert.equal(lot.propertyId, shop.id);
  assert.equal(ZONES[lot.zone].premises?.[lot.premises!].id, 'bait_tackle');
  assert(shop.counter && clear(shop) && clear(shop.counter), 'blocked tackle counter ' + seed);
  const room = city.interiors.find(i => i.place === shop);
  assert(room?.property && room.layout === 'shop' && room.clerkArch);
  const markets = fishMarkets(map);
  assert.equal(markets.length, 1, 'buyer site ' + seed);
  const m = markets[0];
  assert(m.buyers.some(p => clear(p) && buyerAt(map, p.x, p.y) === m), 'blocked market ' + seed);
  const traders = harbourCrew(city).filter(p => p.lot === m.front.lot.id);
  assert.equal(traders.length, m.buyers.length + m.keepers.length);
  if (m.front.lot.marketInfill) {
    assert.equal(m.vans.length, 0);
    for (const s of m.stalls) assert(world.resolveCircle({...s}, .2), 'stall collision ' + seed);
  }
  console.log(seed, generation.version, 'tackle shop and', m.buyers.length, 'market buyers');
}
