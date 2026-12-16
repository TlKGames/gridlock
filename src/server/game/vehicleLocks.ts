// An independent VIN roll keeps old saves reproducible without advancing the room RNG.
import { hash32 } from '../../shared/math';
import { VEHICLES, type VehicleSpec } from '../../shared/packs';

export type DoorLock = 'locked' | 'picked' | 'open';
export const CAR_SKILLS = ['lockpicking', 'hotwiring'] as const;
export type CarSkill = typeof CAR_SKILLS[number];
export const MAX_PRACTICE = 12;
export const carLevel = (xp = 0) => 1 + Math.floor(Math.min(MAX_PRACTICE, Math.max(0, xp)) / 3);
export function attemptSeconds(skill: CarSkill, xp: number, assisted: boolean): number {
  const base = skill === 'lockpicking' ? 4 : 3;
  return base * (1 - (carLevel(xp) - 1) / 8) * (assisted && skill === 'lockpicking' ? 0.5 : 1);
}

const prices = new Map(VEHICLES.filter(s => s.movement === 'wheels' && s.seats > 0 && s.price > 0)
  .map(s => [s.id, s.price]));
const low = Math.min(...prices.values()), high = Math.max(...prices.values());
export function lockChance(price: number): number {
  return high > low ? 0.35 + 0.60 * Math.min(1, Math.max(0, (price - low) / (high - low))) : 0.35;
}
export function initialLock(vin: string, model: VehicleSpec['id']): DoorLock | undefined {
  const price = prices.get(model);
  if (!price) return;
  let h = 2166136261;
  for (let i = 0; i < vin.length; i++) h = Math.imul(h ^ vin.charCodeAt(i), 16777619);
  return hash32(h) / 0x100000000 < lockChance(price) ? 'locked' : 'open';
}
