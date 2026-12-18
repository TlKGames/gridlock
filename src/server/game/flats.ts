// Where an apartment is (the census's units, census.ts; the property app, sellow.ts; buying one,
// housing.ts): a building's units go from the street up, the same number on each floor, lettered
// along it, so unit 7 of a building with 3 a floor is "3A" on the 3rd floor (the street level is the
// 1st). The building has a name, one of RULES.listings.buildings' names with one of its forms
// ("Marlowe Arms"), dealt out to each district's apartment buildings in order, so no two in a
// district share one (past every pairing, a number follows); no names: "Building" and its lot.
import { DISTRICTS, RULES } from '../../shared/packs';
import type { City } from '../../shared/world/cityTypes';
import { FLOOR_H } from '../../shared/world/levels';
import { flatsOf } from './census';
import { ordinal } from './missions/indoors';

export interface FlatPlace {
  /** The building's name, and its district's. */
  building: string;
  district: string;
  /** Its floor, the street level 1. */
  floor: number;
  /** Its number on the door: the floor, then its letter along it ("3A"). */
  apt: string;
}

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

const districtOf = (city: City, lot: number): number => city.blocks[city.lots[lot].block]?.district ?? 0;

/** Each district's apartment buildings, in lot order: a building's place among its district's. */
const orders = new WeakMap<City, Map<number, number>>();
function orderOf(city: City, lot: number): number {
  let m = orders.get(city);
  if (!m) {
    m = new Map();
    const counts = new Map<number, number>();
    for (const l of city.lots) {
      if (!l.building || l.building.kind === 'house' || flatsOf(l.building) <= 0) continue;
      const d = districtOf(city, l.id), n = counts.get(d) ?? 0;
      m.set(l.id, n);
      counts.set(d, n + 1);
    }
    orders.set(city, m);
  }
  return m.get(lot) ?? lot;
}

/** The name of the apartment building on `lot`: each name once with each form before any repeats. */
export function buildingName(city: City, lot: number): string {
  const { names, forms } = RULES.listings.buildings;
  if (!names.length || !forms.length) return `Building ${lot}`;
  const i = orderOf(city, lot), n = names.length, q = Math.floor(i / n);
  const name = `${names[i % n]} ${forms[(q + i) % forms.length]}`, round = Math.floor(q / forms.length);
  return round ? `${name} ${round + 1}` : name;
}

/** Where unit `unit` (1 up) of the apartment building on `lot` is; null for a house (or no building). */
export function flatPlace(city: City, lot: number, unit: number): FlatPlace | null {
  const b = city.lots[lot]?.building;
  if (!b || b.kind === 'house') return null;
  const floors = Math.max(1, Math.floor(b.h / FLOOR_H)), perFloor = Math.max(1, Math.ceil(flatsOf(b) / floors));
  const floor = Math.floor((unit - 1) / perFloor) + 1, along = (unit - 1) % perFloor;
  const letter = along < LETTERS.length ? LETTERS[along] : String(along + 1);
  return { building: buildingName(city, lot), district: (city.geography?.districts ?? DISTRICTS)[districtOf(city, lot)]?.name ?? '', floor, apt: `${floor}${letter}` };
}

/** "Apt 3A, 3rd floor, Marlowe Arms, Northgate". */
export const flatLabel = (f: FlatPlace): string => [`Apt ${f.apt}`, `${ordinal(f.floor)} floor`, f.building, f.district].filter(Boolean).join(', ');
