// What you can carry in Bayhaven: food and first aid from the kiosks, diners, stores and hospitals;
// tools for cars; the goods people carry, keep in their trunks and safes or drop in the street, which
// the pawn shops and salvage yards buy; and the things the police take off you.
import type { ItemSpec } from '../../shared/packs/types';
import { AIRPORT_FOOD } from './airportFood';
import { GUN_PARTS } from './gunParts';

const SNACKS = ['verb:gas', 'property:corner_store'];

/** The space each takes in the inventory grid (docs/INVENTORY.md); anything not here is one cell. */
const CELLS: Record<string, [number, number]> = {
  burger: [2, 1], medkit: [2, 2], toolkit: [3, 2], crowbar: [3, 1], laptop: [3, 2], camera: [2, 1], jewellery: [2, 1], goldbar: [2, 1],
  chest_rig: [2, 2], tac_vest: [3, 3], daypack: [3, 3], duffel: [4, 2], hiking_pack: [4, 4],
  schoolbag: [2, 3], messenger: [3, 2], assault_pack: [3, 4], frame_pack: [4, 5],
  cue_maple: [4, 1], cue_inlaid: [4, 1], cue_carbon: [4, 1], weights_club: [2, 1], weights_pro: [2, 1],
  pot_plastic: [2, 2], clamp_lamp: [1, 2],
};

/** Each item picks up its picture and space by id. */
const I = (it: ItemSpec): ItemSpec => ({ ...it, ...(CELLS[it.id] ? { cells: CELLS[it.id] } : {}) });

export const ITEMS: ItemSpec[] = ([
  // Food: a little health back.
  { id: 'candy', name: 'Candy bar', weight: 0.1, use: { heal: 8 }, sold: SNACKS, price: 3, found: { body: 4, street: 2, trunk: 1 } },
  { id: 'soda', name: 'Can of soda', weight: 0.4, use: { heal: 6 }, sold: [...SNACKS, 'property:diner'], price: 2, found: { street: 2, trunk: 2 } },
  { id: 'coffee', name: 'Coffee to go', weight: 0.4, use: { heal: 10 }, sold: ['verb:gas', 'property:diner'], price: 3, found: { street: 1 } },
  { id: 'sandwich', name: 'Sandwich', weight: 0.3, use: { heal: 20 }, sold: ['property:corner_store', 'property:diner'], price: 7, found: { body: 1, street: 1 } },
  { id: 'burger', name: 'Burger meal', weight: 0.6, use: { heal: 32 }, sold: ['property:diner'], price: 12 },
  // First aid.
  { id: 'bandages', name: 'Bandages', weight: 0.2, use: { heal: 25 }, sold: ['verb:hospital', 'property:corner_store'], price: 40, found: { body: 1, trunk: 2 } },
  { id: 'painkillers', name: 'Painkillers', weight: 0.1, use: { heal: 15 }, sold: ['verb:hospital', 'verb:gas'], price: 25, found: { body: 2, street: 1 } },
  { id: 'medkit', name: 'First-aid kit', weight: 1.2, use: { heal: 70 }, sold: ['verb:hospital'], price: 150, found: { trunk: 2, safe: 1 } },
  // For cars: patch one up, or get into its trunk.
  { id: 'tape', name: 'Duct tape', weight: 0.3, use: { repair: 0.1, upTo: 0.4 }, sold: SNACKS, price: 8, found: { trunk: 3 } },
  { id: 'toolkit', name: 'Toolkit', weight: 3, use: { repair: 0.35, upTo: 0.75 }, sold: ['verb:gas', 'verb:chopshop'], price: 250, found: { trunk: 3 } },
  { id: 'crowbar', name: 'Crowbar', weight: 2.5, use: { open: 'force' }, sold: ['verb:chopshop'], price: 60, found: { trunk: 2, street: 1 } },
  { id: 'lockpicks', name: 'Lock picks', weight: 0.1, use: { open: 'pick', breaks: 0.25 }, sold: ['verb:chopshop'], price: 180, contraband: true, found: { body: 1, trunk: 1 } },
  { id: 'carkey', name: 'Car key', weight: 0.05, key: true },
  // What people carry and keep: worth something to a fence.
  { id: 'phone', name: 'Smartphone', weight: 0.2, value: 90, found: { body: 5, trunk: 1, street: 2 } },
  { id: 'watch', name: 'Wristwatch', weight: 0.1, value: 120, found: { body: 3, safe: 1, street: 1 } },
  { id: 'sunglasses', name: 'Designer sunglasses', weight: 0.1, value: 35, found: { body: 2, street: 2 } },
  // Your own pair, bought at a rink's skate hut (RINK): on any rink, ice or roller court, you skate.
  // Tied by the laces, one cell: a pocket holds them, so anyone can buy a pair.
  { id: 'skates', name: 'Skates', weight: 1.8, value: 30 },
  { id: 'headphones', name: 'Wireless headphones', weight: 0.3, value: 60, found: { body: 1, trunk: 1, street: 2 } },
  { id: 'speaker', name: 'Bluetooth speaker', weight: 0.8, value: 70, found: { trunk: 2, street: 1 } },
  { id: 'tablet', name: 'Tablet', weight: 0.6, value: 160, found: { trunk: 2, street: 1 } },
  { id: 'chain', name: 'Gold chain', weight: 0.1, value: 250, found: { body: 1, safe: 2 } },
  { id: 'wallet', name: 'Credit cards', weight: 0.05, value: 150, contraband: true, found: { body: 3 } },
  { id: 'laptop', name: 'Laptop', weight: 2.4, value: 300, found: { trunk: 3, safe: 1 } },
  { id: 'camera', name: 'Camera', weight: 0.9, value: 200, found: { trunk: 2 } },
  { id: 'jewellery', name: 'Jewelry box', weight: 0.6, value: 650, found: { safe: 3, trunk: 1 } },
  { id: 'goldbar', name: 'Gold bar', weight: 1, value: 2500, found: { safe: 1 } },
  // Off the back of a Swiftbox truck (its doors shot open: server systems/cargoDoors.ts), still taped.
  { id: 'parcel', name: 'Swiftbox parcel', weight: 1.5, value: 45 },
  { id: 'weed', name: 'Bag of weed', weight: 0.1, value: 80, contraband: true, found: { body: 2, trunk: 1, street: 1 } },
  // Worn to carry more: a rig's pouches, a backpack. Pockets alone hold four small things.
  { id: 'chest_rig', name: 'Chest rig', weight: 0.8, container: { wear: 'rig', grids: [[1, 2], [1, 2], [1, 2], [1, 2]] }, sold: ['verb:gunshop'], price: 120, value: 30, found: { trunk: 1 } },
  { id: 'tac_vest', name: 'Tactical vest', weight: 1.6, container: { wear: 'rig', grids: [[2, 2], [2, 2], [1, 2], [1, 2], [1, 1], [1, 1]] }, sold: ['verb:gunshop'], price: 450, value: 110 },
  { id: 'daypack', name: 'Day pack', weight: 0.6, container: { wear: 'backpack', grids: [[4, 4]] }, sold: ['property:corner_store', 'verb:gas'], price: 60, value: 15, found: { trunk: 2, street: 1 } },
  { id: 'duffel', name: 'Duffel bag', weight: 1.1, container: { wear: 'backpack', grids: [[6, 3]] }, sold: ['verb:gunshop'], price: 180, value: 40, found: { trunk: 1 } },
  { id: 'hiking_pack', name: 'Hiking pack', weight: 1.8, container: { wear: 'backpack', grids: [[5, 6]] }, sold: ['verb:gunshop'], price: 550, value: 120 },
  // Smaller and bigger: a kid's schoolbag off the street, a courier's bag from the pawn shop, the gun
  // shop's assault pack (side pouches) and the big framed expedition pack.
  { id: 'schoolbag', name: 'Schoolbag', weight: 0.4, container: { wear: 'backpack', grids: [[3, 3]] }, sold: ['property:corner_store'], price: 25, value: 6, found: { street: 2, trunk: 1, body: 1 } },
  { id: 'messenger', name: 'Messenger bag', weight: 0.7, container: { wear: 'backpack', grids: [[5, 3]] }, sold: ['verb:pawnshop'], price: 90, value: 25, found: { trunk: 1, body: 1 } },
  { id: 'assault_pack', name: 'Assault pack', weight: 1.4, container: { wear: 'backpack', grids: [[4, 5], [1, 3], [1, 3]] }, sold: ['verb:gunshop'], price: 380, value: 90, found: { trunk: 1 } },
  { id: 'frame_pack', name: 'Expedition pack', weight: 2.6, container: { wear: 'backpack', grids: [[6, 7]] }, sold: ['verb:gunshop'], price: 900, value: 200 },
  // Your own cue (two-piece, in its case: it wants a bag), darts or weights, from the pawn shop: carried, the
  // best of them plays at the bar tables. A better cue reads the shot further and takes more english.
  { id: 'cue_maple', name: 'Maple two-piece cue', weight: 0.6, play: { game: 'pool', levels: 0, spin: 0.05 }, sold: ['verb:pawnshop'], price: 180, value: 60, found: { trunk: 0.3 } },
  { id: 'cue_inlaid', name: 'Inlaid custom cue', weight: 0.6, play: { game: 'pool', levels: 1, spin: 0.08 }, sold: ['verb:pawnshop'], price: 650, value: 220 },
  { id: 'cue_carbon', name: 'Carbon-fiber cue', weight: 0.55, play: { game: 'pool', levels: 2, spin: 0.15 }, sold: ['verb:pawnshop'], price: 1400, value: 450 },
  { id: 'darts_brass', name: 'Brass darts', weight: 0.08, play: { game: 'darts', levels: 0, steady: 0.1 }, sold: ['verb:pawnshop'], price: 35, value: 10, found: { trunk: 0.3, body: 0.2 } },
  { id: 'darts_tungsten', name: 'Tungsten darts', weight: 0.07, play: { game: 'darts', levels: 1, steady: 0.2 }, sold: ['verb:pawnshop'], price: 160, value: 50 },
  { id: 'darts_pro', name: '95% tungsten darts', weight: 0.07, play: { game: 'darts', levels: 2, steady: 0.3 }, sold: ['verb:pawnshop'], price: 480, value: 150 },
  // Shuffleboard weights of your own: a truer slide, and the good ones a finer touch.
  { id: 'weights_club', name: 'Club shuffleboard weights', weight: 1.4, play: { game: 'shuffleboard', levels: 0, steady: 0.15 }, sold: ['verb:pawnshop'], price: 70, value: 20, found: { trunk: 0.2 } },
  { id: 'weights_pro', name: 'Tournament shuffleboard weights', weight: 1.5, play: { game: 'shuffleboard', levels: 1, steady: 0.3 }, sold: ['verb:pawnshop'], price: 420, value: 130 },
  // Grow gear (docs/GROW.md): put down in a room of yours. Sold at the corner store until the
  // hardware store opens (GROW.md slice 3).
  { id: 'pot_plastic', name: 'Plastic plant pot', weight: 0.9, place: { cells: [1, 1], h: 0.34, model: 'pot_plastic', tag: 'pot', solid: true }, sold: ['property:corner_store', 'market:1'], price: 15, value: 3 },
  { id: 'clamp_lamp', name: 'Clamp grow lamp', weight: 0.7, place: { cells: [1, 1], h: 0.95, model: 'clamp_lamp', on: 'pot', light: 1.4 }, sold: ['property:corner_store'], price: 45, value: 10 },
] as ItemSpec[]).map(I).concat(GUN_PARTS, AIRPORT_FOOD, [
  // Append to keep existing inventory indices stable. The number matches the awning in world/stalls.ts.
  { id: 'apple', name: 'Apple', weight: 0.2, use: { heal: 5 }, sold: ['market:0'], price: 2 },
  { id: 'orange', name: 'Orange', weight: 0.2, use: { heal: 7 }, sold: ['market:0'], price: 3 },
  { id: 'bouquet', name: 'Wildflower bouquet', weight: 0.3, sold: ['market:1'], price: 8, value: 2 },
  { id: 'loaf', name: 'Fresh loaf', weight: 0.5, use: { heal: 14 }, sold: ['market:2'], price: 5 },
  { id: 'cheese', name: 'Farmhouse cheese', weight: 0.3, use: { heal: 18 }, sold: ['market:2'], price: 7 },
  { id: 'pickgun', name: 'Lock pick gun', weight: 0.4, sold: ['verb:chopshop'], price: 600, contraband: true },
]);
