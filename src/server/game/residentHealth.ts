import { PROFESSIONS, RULES } from '../../shared/packs';
import { PF } from '../../shared/protocol';
import { Rng } from '../../shared/rng';
import type { Census, Resident } from './census';

// Stored by stable pack ID. Unaffected residents cost no per-record save space.
export type Condition = [id: string, severity: number];
const MAX = 3;
const depression = (id: string) => id === 'low' || id === 'depression';
function eligible(r: Resident, id: string): boolean {
  return !r.conditions?.some(([key]) => key === id || depression(key) && depression(id));
}

// Before tracking and scheduling. Saves with this marker include the
// negative results too, so a birthday or reload never rerolls the city.
export function seedHealth(c: Census, seed: number): void {
  if (!RULES.residentHealth || c.healthReady) return;
  for (const r of c.residents) assignHealth(r, seed);
  c.healthReady = true;
}

/** An isolated stream so a pack change cannot reroll a job, family or name. */
export function assignHealth(r: Resident, seed: number): void {
  const rules = RULES.residentHealth;
  if (!rules || r.conditions || r.deceased || r.moved) return;
  const rng = new Rng(seed ^ Math.imul(r.id, 0x45d9f3b) ^ 0x51be22);
  const age = r.age ?? 30, band = age < 18 ? 0 : age < 65 ? 1 : 2;
  const camp = PROFESSIONS.some(p => p.id === r.profession && p.life === 'homeless');
  const selected: Condition[] = [];
  for (const spec of rules.conditions) {
    const factor = !camp ? 1 : spec.kind === 'addiction' ? rules.campAddiction : spec.kind === 'mental' ? rules.campMental : 1;
    const weight = r.identity?.gender === 'female' ? spec.female ?? 1 : 1;
    if (!rng.chance(spec.rates[band] * factor * weight / 1000)) continue;
    if (depression(spec.id) && selected.some(([id]) => depression(id))) continue;
    const [min, max] = spec.severity ?? [1, 3];
    selected.push([spec.id, rng.int(min, max)]);
  }
  // Limit combinations without always dropping conditions late in the list.
  while (selected.length > MAX) selected.splice(rng.int(0, selected.length - 1), 1);
  if (selected.length) r.conditions = selected;
}

/** Housing loss and bereavement are events, never a per-frame lottery. */
export function healthEvent(r: Resident, seed: number, day: number, event: 'eviction' | 'loss'): boolean {
  const rules = RULES.residentHealth;
  if (!rules || r.deceased || r.moved || (r.age ?? 30) < 18 || (r.conditions?.length ?? 0) >= MAX) return false;
  const eviction = event === 'eviction';
  const rng = new Rng(seed ^ Math.imul(day, 0x9e3779b1) ^ Math.imul(r.id, 0x85ebca77) ^ (eviction ? 1729 : 7331));
  if (!rng.chance(eviction ? rules.evictionChance : rules.lossChance)) return false;
  const id = eviction ? 'anxiety' : 'low';
  if (!eligible(r, id)) return false;
  r.conditions = [...(r.conditions ?? []), [id, eviction ? rng.int(1, 3) : 1]];
  return true;
}

export function conditionFlags(r: Resident): number {
  let flags = 0;
  for (const [id] of r.conditions ?? []) {
    if (id === 'knee') flags |= PF.limp;
    if (id === 'eye') flags |= PF.patch;
    if (id === 'hand') flags |= PF.leftHandAbsent;
  }
  return flags;
}

export function walkFactor(r: Resident): number {
  const knee = r.conditions?.find(([id]) => id === 'knee');
  return knee ? 1 - .06 * knee[1] : 1;
}

/** Restrict changes to optional leisure. Work, family and errands keep priority. */
export function leisurePlan(r: Resident) {
  let quiet = false, familiar = false, reduction = 0;
  for (const [id, severity] of r.conditions ?? []) {
    if (id === 'memory') familiar = true;
    if (['anxiety', 'panic', 'ptsd', 'psychosis', 'hearing', 'alcohol', 'gambling'].includes(id)) quiet = true;
    if (depression(id) || ['back', 'asthma', 'knee', 'opioids', 'meth'].includes(id)) reduction = Math.max(reduction, 15 * severity);
  }
  return { quiet, familiar, reduction };
}

export function wellbeing(r: Resident, day: number): string {
  const list = r.conditions;
  if (list?.length) {
    const [id] = list[(day + r.id) % list.length];
    const spec = RULES.residentHealth?.conditions.find(s => s.id === id);
    if (spec) return spec.line;
  }
  return "I'm doing okay today. Thanks for asking.";
}
