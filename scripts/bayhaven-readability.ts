// Keep the camera samples and indirectly addressed model inventory reproducible.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DISTRICTS } from '../src/shared/packs';
import { CityMap, generateCity } from '../src/shared/world/city';
import { MAP_H } from '../src/shared/world/cityTypes';

const city = generateCity(1337);
const map = new CityMap(city);
const active = new Set(city.cellDistrict.filter(i => i >= 0));
const cameras: [string, number, number][] = [
  ["Crown Center", 1004.7, 846.6],
  ["Exchange Row", 1187.4, 757.3],
  ["Midtown", 854.5, 652.7],
  ["Lantern Square", 1248.7, 995.8],
  ["Halcyon Park", 808.1, 995.8],
  ["Market Street", 612.5, 846.6],
  ["Old Quarter", 1144.3, 432.6],
  ["Tannery Flats", 1453.5, 1329.9],
  ["Northgate", 737.4, 263.5],
  ["Brickfield", 432.0, 550.7],
  ["Larchmont", 269.7, 263.5],
  ["Willow Heights", 149.0, 846.6],
  ["Cedar Glen", 432.0, 197.5],
  ["Fort Calder", 1762.6, 197.5],
  ["Ironworks", 1502.0, 489.9],
  ["Foundry Lane", 1668.5, 846.6],
  ["Pier Nine", 1862.9, 1208.9],
  ["Saltmarsh Docks", 1762.6, 1655.1],
  ["Herring Quay", 1453.5, 1919.0],
  ["The Pits", 496.2, 1552.6],
  ["Ashgrove", 808.1, 1767.4],
  ["San Isidro", 1187.4, 1655.1],
  ["Riverside", 1004.7, 1374.0],
  ["Delancey", 1453.5, 1710.1],
  ["Shoreline Park", 149.0, 1208.9],
  ["Eastfield", 2046.5, 432.6],
  ["Ashby", 2046.5, 938.4],
  ["Millbrook", 2046.5, 1655.1],
  ["Harrow Corners", 2296.4, 197.5],
  ["Pike's Crossing", 2296.4, 846.6],
  ["Cedar Hollow", 2419.3, 1919.0],
  ["Pine Acres", 2419.3, 550.7],
  ["Shady Rest", 2419.3, 1146.2],
  ["Cooper Flats", 2807.6, 432.6],
  ["Mill Run", 2807.6, 938.4],
  ["Dry Fork", 2928.8, 1767.4],
  ["Gannet Point", 149.0, 1919.0],
];
assert.equal(active.size, 37);
assert.equal(new Set(cameras.map(([name]) => name)).size, active.size);
for (const [name, x, y] of cameras) {
  const i = map.districtAt(x, y);
  assert(active.has(i));
  assert.equal(DISTRICTS[i].name, name);
}
const cobalt = DISTRICTS.findIndex(d => d.name === 'Cobalt Bay');
assert(cobalt >= 0 && !active.has(cobalt));
const gannet = DISTRICTS.find(d => d.name === 'Gannet Point')!;
const airport = city.airports![0];
const { x0, x1, y0, y1 } = airport.site;
// The authored seed sits inside the airport but outside the street grid.
assert(gannet.x * MAP_H >= x0 && gannet.x * MAP_H <= x1);
assert(gannet.y * MAP_H >= y0 && gannet.y * MAP_H <= y1);
const terminal = city.lots[airport.terminal].rect;
assert.equal(DISTRICTS[map.districtAt((terminal.x0 + terminal.x1) / 2, (terminal.y0 + terminal.y1) / 2)].name, 'Gannet Point');

// A literal string search misses aliases and composite keys. Inspect each shipped pack once.
const packs = {
  garage: 'armor_pushbar humvee_armor humvee_lift jeep_lift lift_shock limo_armor pickup_armor pickup_lift police_suv_armor police_suv_lift sedan_armor suv_armor suv_lift van_armor',
  park: 'camp_igloo_dome camp_igloo_ridge gift_box gift_coal market_stall_0 market_stall_1 market_stall_2 sleigh_wreck',
  rural: 'auction_barn_roof auction_pen_gate chain_fence chain_fence_tin chain_gate corn_gold corn_green corn_stubble crushed_car farm_gate_tube farm_wire farm_wire_brace prison_admin prison_admin_roof prison_cell_door prison_cellblock_loft prison_cellblock_roof prison_mess_roof scarecrow wreck wreck_pickup',
  snowmen: 'snowman_far snowman_small_far snowman_lopsided_far snowman_big_far',
  swifty: 'swift_pulse',
  vehicles: 'blitzen bob_sleigh bob_sleigh_trailer cutter_sleigh cutter_sleigh_trailer festive_heli nicky_sleigh reindeer',
  weapons: 'flamethrower_pack',
};
let count = 0;
for (const [pack, list] of Object.entries(packs)) {
  const file = readFileSync(new URL(`../src/client/models/${pack}.glb`, import.meta.url));
  const glb = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12))) as {
    nodes: { extras?: { model?: string } }[];
  };
  const names = new Set(glb.nodes.map(n => n.extras?.model));
  for (const key of list.split(' ')) {
    assert(names.has(key), `${pack} missing ${key}`);
    count++;
  }
}
console.log(`Verified ${active.size} districts, airport terminal and ${count} indirect model keys`);
