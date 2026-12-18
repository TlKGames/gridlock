// What the client is told about your inventory (server game/items, docs/INVENTORY.md), and how it
// asks for a thing to be moved. Everything is checked again on the server.
import type { BoxKind, EquipSlot } from './gearGrid';

/** A thing in an inventory: `u` names it in moves; `id` is the item's or the gun's pack id; `n` how
 *  many (a gun: 1); `ammo` a gun's rounds, loaded and spare; `car` a key's car; `bought` paid for,
 *  so it stays with you when you die. `parts`: a gun's fitted parts, by item id. */
export interface GearItem { legacy?:[number,number]; inside?: GearGrid[]; u: number; id: string; gun?: true; n: number; ammo?: number; car?: string; bought?: true; full?: true; parts?: string[] }
/** A thing where it lies: [column, row, 1 turned on its side, the thing]. */
export type GearPlaced = [number, number, 0 | 1, GearItem];
export interface GearGrid { w: number; h: number; at: GearPlaced[] }

/** What a player near you is offering you, and for how much. */
export interface ItemOffer { id: string; from: number; name: string; item: { id: string; n: number; gun?: true; taggedFish?: true }; price: number }

/** Your inventory as the server keeps it, with what's around you to use it on. */
export interface GearView {
  slots: Partial<Record<EquipSlot, GearItem>>;
  /** The grids you carry: your pockets, and those of the rig and backpack you wear. */
  pockets: GearGrid[]; rig: GearGrid[]; backpack: GearGrid[];
  kg: number;
  /** The grid beside yours: the open trunk of the parked car you're at the back of (server
   *  items/trunks.ts), else the stash at the property of yours you're at. */
  stash: { id?: string; name: string; grid: GearGrid; choices?: { id: string; name: string }[] } | null;
  /** A parked car whose shut trunk you're standing at and could get open (picks or a crowbar). */
  trunk: { vid: number; name: string } | null;
  /** Players close enough to hand things to: [player id, name]. */
  near: [number, string][];
  offer: ItemOffer | null;
  /** Where what fell off you when you died still lies (till it's all picked up or gone): [x, y]. */
  grave: [number, number] | null;
  /** At a workbench (a gun shop's, or at a place of yours): guns can be worked on (hud/gunsmith.ts). */
  bench: boolean;
}

/** Where a moved thing goes: an equip slot, a cell in one of a box's grids, or onto a stack of the
 *  same thing (`onto`: its `u`). */
export type GearDest = { slot: EquipSlot } | { box: BoxKind; g: number; x: number; y: number; r: 0 | 1 } | { onto: number };

/** `move`: to `to` (a GearDest). `equip`: into its slot (swapping out what's there). `quick`: across
 *  to the stash you're at, or back. `split`: `n` off a stack, to the first free space. At a workbench:
 *  `fit` part `u` to gun `to`; `unfit` the part in slot `n` (a PART_SLOTS index) off gun `u`. */
export type ItemOp = 'selectStash' | 'use' | 'drop' | 'give' | 'offer' | 'accept' | 'decline' | 'trunk' | 'move' | 'equip' | 'quick' | 'split' | 'fit' | 'unfit';
