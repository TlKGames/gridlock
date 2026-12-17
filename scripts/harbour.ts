// Headless checks of the fishing harbor (world/harbour.ts, harbourLots.ts): Bayhaven's harbor zone
// gets its wharf, piers, breakwater and boatyard off the quay, inside the sea margin; the decks are dry
// and the basin between them is water a boat can use; the quay's rail opens onto the wharf; every
// premises the pack lists is laid out, the properties that trade from them take their own lots and
// nothing else does; the boats' berths lie alongside the piers, afloat.
// `npx tsx scripts/harbour.ts [seed]`
import { FIRMS, PEDS, PROFESSIONS, RULES, VEHICLES, ZONES, PROPERTIES } from '../src/shared/packs';
import { harbourCrew } from '../src/shared/world/harbourCrew';
import { World } from '../src/server/game/world';
import { generateCity } from '../src/shared/world/city';
import { createCensus, restoreHarbourWorkplaces } from '../src/server/game/census';
import { Population } from '../src/server/game/systems/population';
import { staffDuty } from '../src/server/game/serviceRoster';
import { marketVans } from '../src/server/game/systems/fishMarket';
import { MAP_H, MAP_W } from '../src/shared/world/cityTypes';
import { harbourDecks, WHARF_D } from '../src/shared/world/harbour';
import { markets } from '../src/shared/world/fishMarket';
import { DOCK_DEPTH, moorings } from '../src/shared/world/moorings';
import { afloat } from '../src/shared/sim/boat';

let failed = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
const mid = (r: { x0: number; y0: number; x1: number; y1: number }) => ({ x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 });

function audit(seed: number) {
  console.log('Bayhaven seed', seed);
  const w = new World(seed), { city, map, statics } = w;
  const census = createCensus(city, seed);
  const population = new Population(w, census, true);
  const hs = city.harbours ?? [];
  check(hs.length === 1, `one harbor (${hs.map((h) => `${h.shore} ${Math.round(h.a)}..${Math.round(h.b)}, ${h.piers.length} piers`).join('; ')})`);
  for (const h of hs) {
    const decks = [h.wharf, h.hard, h.slip, ...h.piers, ...h.mole];
    check(decks.every((r) => r.x0 >= 0 && r.y0 >= 0 && r.x1 <= MAP_W && r.y1 <= MAP_H), 'inside the map');
    check(decks.every((r) => { const c = mid(r); return !map.isWater(c.x, c.y) && !statics.boatWater(c.x, c.y); }), 'every deck is dry ground');
    // The basin: between the piers, off the wharf's face, is water.
    const across = h.shore === 'n' || h.shore === 's', sea = h.shore === 'n' || h.shore === 'w' ? -1 : 1;
    const at = (t: number, d: number) => across ? { x: t, y: h.quay + sea * d } : { x: h.quay + sea * d, y: t };
    const p0 = mid(h.piers[0]), p1 = mid(h.piers[1] ?? h.piers[0]);
    const tm = across ? (p0.x + p1.x) / 2 : (p0.y + p1.y) / 2;
    const basin = at(tm, WHARF_D + 8);
    check(map.isWater(basin.x, basin.y) && statics.boatWater(basin.x, basin.y), 'the basin between the piers is water');
    // The quay's rail opens onto the wharf: walk off the promenade onto it.
    const w = mid(h.wharf), on = at(across ? w.x : w.y, 3), back = at(across ? w.x : w.y, -1.5);
    let blocked = false;
    for (let s = 0; s <= 1; s += 0.05) if (statics.resolveCircle({ x: back.x + (on.x - back.x) * s, y: back.y + (on.y - back.y) * s }, 0.35)) blocked = true;
    check(!blocked, 'you walk from the promenade onto the wharf');
    check(city.obstacles.some((o) => o.kind === 'harbour' && !o.obb), 'the light stands on the breakwater');
    check(city.obstacles.filter((o) => o.kind === 'harbour' && o.obb).length > 40, 'armor stones along the breakwater');
  }

  // The premises: every one the zone lists, as many as it asks for.
  for (const z of ZONES) {
    if (z.layout !== 'harbour') continue;
    const zi = ZONES.indexOf(z);
    const lots = city.lots.filter((l) => l.zone === zi && l.premises !== undefined);
    for (const id of new Set((z.premises ?? []).map((p) => p.id))) {
      const want = (z.premises ?? []).filter((p) => p.id === id).reduce((n, p) => n + p.count, 0);
      const got = lots.filter((l) => z.premises![l.premises!].id === id && l.building).length;
      check(got === want, `${id}: ${got} of ${want} laid out with a building`);
    }
    check(city.lots.filter((l) => l.zone === zi && l.harbour === 'quay').every((l) => l.front === -1 || l.front === city.lots.find((q) => q.zone === zi && q.harbour === 'quay')!.front), 'the quay row faces the water');
  }
  for (const p of PROPERTIES.filter((s) => s.premises)) {
    const pi = PROPERTIES.indexOf(p);
    const lot = city.lots.find((l) => l.property === pi);
    check(!!lot && ZONES[lot.zone].premises?.[lot.premises!]?.id === p.premises, `${p.id} trades from its own premises`);
  }
  check(city.lots.every((l) => l.premises === undefined || l.service === undefined), 'no service takes a premises lot');

  // Berths alongside the piers, a boat afloat at each.
  const berths = moorings(city).filter((m) => m.berth);
  check(berths.length >= hs.reduce((n, h) => n + h.piers.length * 2, 0), `${berths.length} berths`);
  // The harbor's working boats lie there (systems/moorings.ts); the biggest of them must float at each.
  const fleet = VEHICLES.filter((v) => v.roles.includes('fishing'));
  check(fleet.length > 0, `the pack has working boats (${fleet.map((v) => v.id).join(', ')})`);
  const boat = [...fleet, ...VEHICLES.filter((v) => v.roles.includes('moored'))].sort((a, b) => b.length * b.width - a.length * a.width)[0];
  check(berths.every((m) => {
    const off = DOCK_DEPTH + boat.width / 2 + 0.5;
    return !map.isWater(m.x - m.nx, m.y - m.ny) && afloat({ x: m.x + m.nx * off, y: m.y + m.ny * off, angle: m.angle, vx: 0, vy: 0, av: 0, alt: 0 }, boat, statics);
  }), `a ${boat.id} is afloat at every berth, dry deck beside it`);
  // Nothing stacked on the wharf stands in a berth's way, or off the deck.
  const decks = harbourDecks(city), onDeck = (x: number, y: number) => decks.some((r) => x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1);
  const stacks = city.obstacles.filter((o) => o.kind === 'harbour' && !o.obb && o.h < 2 && onDeck((o.rect.x0 + o.rect.x1) / 2, (o.rect.y0 + o.rect.y1) / 2));
  check(stacks.length > 0 && stacks.every((o) => !map.isWater((o.rect.x0 + o.rect.x1) / 2, (o.rect.y0 + o.rect.y1) / 2)), `${stacks.length} stacks of boxes and pots stand on the wharf`);

  // The market (world/fishMarket.ts): its stalls out front, solid; the keepers and buyers stand clear of
  // everything; the vans on the wharf, clear of the stacks, nose to tail.
  for (const m of markets(city)) {
    check(m.stalls.length === m.spec.stalls && m.stalls.every((s) => !map.isWater(s.x, s.y) && !map.onRoad(s.x, s.y)), `${m.front.spec.id}: ${m.stalls.length} stalls out front, off the road`);
    check(m.stalls.every((s) => !!statics.resolveCircle({ x: s.x, y: s.y }, 0.3)), 'the stalls are solid');
    const van = VEHICLES.find((v) => v.id === m.spec.vans[0].id)!;
    check(m.vans.length === m.spec.vanCount && m.vans.every((v) => onDeck(v.x, v.y) && !statics.resolveCircle({ x: v.x, y: v.y }, van.width / 2)), `${m.vans.length} vans drawn up on the wharf, clear of the stacks`);
  }

  // Its people (PremisesSpec.staff; world/harbourCrew.ts, bayhaven/harbourWork.ts): every trade the
  // premises name is a profession with its own dress and shifts, each post has a spot with room to
  // stand on dry ground, and each premises' trades inside, and a firm, are its own.
  const harbourZones = ZONES.filter((z) => z.layout === 'harbour');
  const staffed = harbourZones.flatMap((z) => (z.premises ?? []).flatMap((p) => p.staff ?? []));
  check(staffed.every((s) => { const p = PROFESSIONS.find((q) => q.id === s.profession); return !!p?.shifts && PEDS.some((a) => a.id === p.arch); }), `${new Set(staffed.map((s) => s.profession)).size} outdoor trades, each dressed and on shifts`);
  const crew = harbourCrew(city);
  const wanted = city.lots.reduce((n, l) => n + (l.premises === undefined || !l.building ? 0 : (ZONES[l.zone].premises?.[l.premises]?.staff ?? []).reduce((a, s) => a + s.count, 0)), 0);
  check(crew.length === wanted, `${crew.length} of ${wanted} harbor posts placed`);
  const cramped = crew.filter((c) => map.isWater(c.x, c.y) || !!statics.resolveCircle({ x: c.x, y: c.y }, 0.3));
  check(!cramped.length, `every post has room to stand${cramped.length ? ': not ' + cramped.map((c) => c.profession + '/' + c.n).join(', ') : ''}`);
  for (const id of new Set(harbourZones.flatMap((z) => (z.premises ?? []).map((p) => p.id)))) {
    const tag = 'premises:' + id;
    if (PROPERTIES.some((p) => p.premises === id)) continue; // a shop's: its counter's trade
    check(PROFESSIONS.some((p) => p.at?.includes(tag)) && FIRMS.some((f) => f.at.includes(tag)), `${id}: its own trades inside and its own firm`);
  }

  // Garage courts came after both infill and compact kiosks. The pre-infill
  // save has no garage rooms at the tail of its interior list.
  const legacy = generateCity(seed, { harbourInfill: false, compactKiosks: false, garageBlock: false });
  check(legacy.lots.every((l, i) => city.lots[i]?.block === l.block && city.lots[i].property === l.property && city.lots[i].service === l.service) &&
    legacy.properties.every((p, i) => city.properties[i]?.lot === p.lot && city.properties[i].spec === p.spec) &&
    legacy.buildings.every((b, i) => city.buildings[i]?.lot === b.lot) &&
    legacy.interiors.every((r, i) => city.interiors[i]?.place.lot === r.place.lot), 'existing lot, property, building and interior indexes preserved');
  if (legacy.lots.length < city.lots.length) {
    const saved = createCensus(legacy, seed);
    const old = saved.firms!.map(f => [f.lot, f.owner]);
    restoreHarbourWorkplaces(city, saved);
    const once = JSON.stringify([saved.addresses, saved.firms]);
    restoreHarbourWorkplaces(city, saved);
    check(once === JSON.stringify([saved.addresses, saved.firms]) && old.every(([lot, owner], i) =>
      saved.firms![i].lot === lot && saved.firms![i].owner === owner) &&
      city.lots.filter(l => l.premises !== undefined).every(l => saved.addresses.some(a => a.lot === l.id && a.jobs > 0 && !a.homes) &&
        (l.property !== undefined || saved.firms!.some(f => f.lot === l.id))), 'legacy workplaces restored once with ownership intact');
  }
  const sites = city.lots.filter(l => l.premises !== undefined);
  check(sites.length === 14, 'all 14 workplaces present');
  for (const lot of sites) {
    const spec = ZONES[lot.zone].premises![lot.premises!];
    const room = city.interiors.find(i => i.place.lot === lot.id);
    const address = census.addresses.find(a => a.lot === lot.id);
    check(!!address && address.homes === 0 && address.jobs >= (spec.jobs ?? 1) &&
      !!room && !['home', 'flats', 'apartments'].includes(room.layout) && room.floors.every(f => f.use !== 'flats') &&
      !statics.resolveCircle({ ...room.counter }, 0.35), spec.id + ' has a workplace, jobs and a clear counter');
    if (lot.property !== undefined) {
      const p = city.properties[lot.propertyId!];
      check(p?.lot === lot.id && p.spec === lot.property && room?.place === p && !!p.counter &&
        !!population.residents?.hasCounter(lot.id) && census.residents.some(r => r.job?.lot === lot.id && r.job.role === 'clerk'),
        spec.id + ' is listed with a staffed counter');
    } else check(!!census.firms?.some(f => f.lot === lot.id && FIRMS.some(def => def.id === f.spec && def.at.includes('premises:' + spec.id))), spec.id + ' has its own firm');
  }
  check(crew.length === 34 && crew.every(c => {
    const post = w.services?.posts.get(c.lot + '/' + staffDuty(c.profession, c.n));
    return !!post?.staff.length && post.staff.every(Boolean);
  }), 'all 34 outdoor posts staffed across shifts');
  const vans = marketVans(w);
  check(vans.length === 4 && vans.every((v, j) => {
    const type = VEHICLES[v.type];
    return !statics.resolveObb({ ...v }, type.length / 2, type.width / 2) &&
      vans.slice(0, j).every(u => Math.hypot(v.x - u.x, v.y - u.y) >= (type.length + VEHICLES[u.type].length) / 2);
  }), 'four separated van footprints clear of obstacles');
}

const first = Number(process.argv[2] ?? RULES.citySeed);
for (let seed = first; seed <= first + (process.argv[2] ? 0 : 9); seed++) audit(seed);

console.log(failed ?`${failed} check(s) failed` : 'all ok');
process.exit(failed ? 1 : 0);
