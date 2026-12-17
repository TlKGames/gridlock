// A census household is the family unit. Its surname survives changes in membership.
import { NAME_PARTS, type Gender } from '../../shared/packs/characters';
import { Rng } from '../../shared/rng';
import type { Census, Resident } from './census';

// A new family used to rebuild the membership and name counts of the entire
// city. Keep only the name counts between arrivals. Any other change to the
// roster (a birth, a new post or loading a save) takes the full rebuild path.
interface Names {
  used: Map<string, Set<string>>; frequency: Map<string, number>; surnameUse: Map<string, number>;
  residents: number; households: number;
}
const indexes = new WeakMap<Census, Names>();

export function assignFamilyNames(census: Census, seed: number, arriving?: Resident[]): void {
  const prior = indexes.get(census);
  const appended = arriving && prior && prior.residents === census.residents.length - arriving.length &&
    arriving.every((r, i) => r === census.residents[prior.residents + i] && !r.identity?.name);
  const births = appended && prior.households === census.households.length &&
    arriving.every(r => r.role === 'child' && census.households[r.household - 1].surname);
  const incremental = births || (appended && prior.households < census.households.length &&
    arriving.every(r => r.household === census.households.length));
  const members = new Map<number, Resident[]>();
  const used = incremental ? prior.used : new Map<string, Set<string>>();
  const frequency = incremental ? prior.frequency : new Map<string, number>();
  const remember = (name: string) => {
    const split = name.indexOf(' ');
    const given = split < 0 ? name : name.slice(0, split);
    const surname = name.slice(split + 1);
    let family = used.get(surname);
    if (!family) used.set(surname, family = new Set());
    family.add(given);
    frequency.set(given, (frequency.get(given) ?? 0) + 1);
  };
  for (const r of incremental ? arriving : census.residents) {
    let family = members.get(r.household);
    if (!family) members.set(r.household, family = []);
    family.push(r);
    if (census.households[r.household - 1].surname && r.identity) remember(r.identity.name);
  }

  const rng = new Rng(seed ^ 0x5355524e);
  const surnameUse = incremental ? prior.surnameUse : new Map<string, number>();
  const countSurname = (s: string) => surnameUse.set(s, (surnameUse.get(s) ?? 0) + 1);
  const homes = births ? [...members.keys()].sort((a, b) => a - b).map(id => census.households[id - 1])
    : incremental ? census.households.slice(prior.households) : census.households;
  if (!births) for (const h of homes) if (h.surname) countSurname(h.surname);
  const temporary: string[] = [];
  const target = Math.ceil(census.households.length / NAME_PARTS.last.length);
  for (const h of homes) {
    const family = members.get(h.id);
    if (!family?.length) continue;
    const established = !!h.surname;
    // Older rooms recorded separate names for each relative. The first male member by
    // census order supplies the married surname. A family with no male keeps its own.
    const anchor = family.find(r => r.identity?.gender === 'male') ?? family.find(r => r.identity);
    // Grown up and moved out: the name they were born with (their parents' home is named first).
    const parents = h.from ? census.households[h.from - 1]?.surname : undefined;
    if (!h.surname && parents) { h.surname = parents; countSurname(parents); }
    if (!h.surname) {
      const inherited = anchor?.identity?.name.split(' ')[1];
      if (inherited && (surnameUse.get(inherited) ?? 0) < target) h.surname = inherited;
      else {
        // Spread new and overrepresented legacy families across the expanded pool.
        const least = Math.min(...NAME_PARTS.last.map(s => surnameUse.get(s) ?? 0));
        h.surname = rng.pick(NAME_PARTS.last.filter(s => (surnameUse.get(s) ?? 0) === least));
      }
      countSurname(h.surname);
    }
    for (const r of family) {
      if (established && r.identity?.name) continue;
      // A roommate isn't family: their own name.
      if (r.role === 'roommate' && !r.surname) {
        const least = Math.min(...NAME_PARTS.last.map(s => surnameUse.get(s) ?? 0));
        r.surname = rng.pick(NAME_PARTS.last.filter(s => (surnameUse.get(s) ?? 0) === least));
        countSurname(r.surname);
        if (incremental) temporary.push(r.surname);
      }
      const surname = r.role === 'roommate' ? r.surname! : h.surname!;
      const gender: Gender = r.identity?.gender ??
        (new Rng(seed ^ Math.imul(r.id, 0x85ebca6b)).chance(0.5) ? 'male' : 'female');
      // Keep pack order and the exact RNG draw, without allocating every
      // possible full name or filtering the whole pack several times.
      const taken = used.get(surname), pool: string[] = [];
      let least = Infinity, unused = false;
      for (const g of NAME_PARTS[gender]) {
        if (g.length + surname.length >= 16) continue;
        if (!taken?.has(g)) {
          if (!unused) { least = Infinity; unused = true; }
        } else if (unused) continue;
        const count = frequency.get(g) ?? 0;
        if (count < least) { pool.length = 0; least = count; }
        if (count === least) pool.push(g);
      }
      const previous = r.identity?.name.split(' ')[0];
      const given = previous && pool.includes(previous) ? previous : rng.pick(pool);
      r.identity = { gender, name: given + ' ' + surname };
      remember(r.identity.name);
    }
  }
  // The next naming pass counts household surnames, not temporary roommate
  // choices. On a rebuild count each established home exactly once.
  for (const s of temporary) surnameUse.set(s, surnameUse.get(s)! - 1);
  if (!incremental) {
    surnameUse.clear();
    if (!births) for (const h of homes) if (h.surname) countSurname(h.surname);
  }
  indexes.set(census, { used, frequency, surnameUse, residents: census.residents.length, households: census.households.length });
}
