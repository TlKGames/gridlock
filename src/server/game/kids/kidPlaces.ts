import { assignHealth } from '../residentHealth';
import { appendHousehold, appendResident } from '../../censusSnapshot';
// Where the town's kids are, and when (docs/SPRINT.md 24). Kids of school age (KID_AGES) are out by
// day: in class on school days (out front of the school at recess), after school, on weekends and all
// summer playing in front of home and in the parks or out with a parent, and the children's home's
// kids out front of it. The little ones and the teenagers stay in. The census side: who's whose,
// the children's home's household, and where a kid with no grown-up left goes to live.
import { dateOf } from '../../../shared/calendar';
import { weekday } from '../../../shared/gameTime';
import { PEDS, PROFESSIONS } from '../../../shared/packs';
import { NAME_PARTS } from '../../../shared/packs/characters';
import { Rng } from '../../../shared/rng';
import type { Census, Household, Resident } from '../census';
import { ADULT } from '../families';
import { remember } from '../feelings';
import { settleProfession } from '../professions';
import type { World } from '../world';

/** The ages out in the street. */
export const KID_AGES = [5, 12] as const;
/** Minutes of the day: kids are out by day; in class; the recesses, out front of the school. */
const DAY = [7 * 60 + 30, 20 * 60 + 30], CLASS = [8 * 60, 15 * 60];
const RECESS = [[10 * 60, 10 * 60 + 30], [12 * 60, 12 * 60 + 45]];
/** How many kids live at the children's home when there are no orphans in town yet. */
const CARE_KIDS = 6;

export const isKid = (r: Resident): boolean =>
  !r.deceased && !r.moved && r.role === 'child' && (r.age ?? ADULT) >= KID_AGES[0] && (r.age ?? ADULT) <= KID_AGES[1];
const grown = (r: Resident) => !r.deceased && !r.moved && (r.age ?? ADULT) >= ADULT;

export const summer = (w: World): boolean => dateOf(w.calendarDay, w.gameMinutes, w.calendar).season === 'summer';
export const schoolDay = (w: World): boolean => weekday(w.gameDay) < 5 && !summer(w);
export const daytime = (w: World): boolean => w.gameMinutes >= DAY[0] && w.gameMinutes < DAY[1];
export const inClass = (w: World): boolean => schoolDay(w) && w.gameMinutes >= CLASS[0] && w.gameMinutes < CLASS[1];
export const recess = (w: World): boolean => inClass(w) && RECESS.some(([a, b]) => w.gameMinutes >= a && w.gameMinutes < b);

/** What a kid wears now (a PEDS index; -1: a universe with no kids). */
export function kidArch(w: World, care: boolean): number {
  const wear = care ? 'care' : schoolDay(w) && w.gameMinutes < 16 * 60 ? 'school' : summer(w) ? 'summer' : 'play';
  const i = PEDS.findIndex((p) => p.child && p.kidWear === wear);
  return i >= 0 ? i : PEDS.findIndex((p) => p.child);
}

/** Every place of a verb. */
export const placesOf = (w: World, verb: string) => w.city.services.filter((p) => p.verb === verb);

/** The children's home's lot (none in a city without one). */
export const careLot = (w: World): number | undefined => placesOf(w, 'childrens_home')[0]?.lot;

/** The children's home's household in the census: made the first time it's wanted. Never on the
 *  housing market (it's on a service's lot: housing.ts market). */
export function careHousehold(w: World, census: Census): Household | undefined {
  const lot = careLot(w);
  if (lot === undefined) return undefined;
  let h = census.households.find((o) => o.lot === lot && !o.gone);
  if (!h) {
    h = { id: census.households.length + 1, lot, unit: 0, means: 1, carless: true, surname: placesOf(w, 'childrens_home')[0].name };
    h = appendHousehold(census, h);
  }
  return h;
}

/** A town with no orphans yet still has kids at its children's home: CARE_KIDS of them, named and
 *  in the census like anyone (made once). */
export function seedCare(w: World, census: Census): void {
  const h = careHousehold(w, census);
  if (!h || census.residents.some((r) => r.household === h.id)) return;
  const rng = new Rng(w.seed ^ 0x6b696473);
  let id = census.residents.reduce((max, r) => Math.max(max, r.id), 0);
  const child = PROFESSIONS.find((p) => p.life === 'child');
  for (let k = 0; k < CARE_KIDS; k++) {
    const gender = rng.chance(0.5) ? 'male' : 'female';
    const name = `${rng.pick(NAME_PARTS[gender])} ${rng.pick(NAME_PARTS.last)}`;
    const r: Resident = { id: ++id, household: h.id, job: null, age: rng.int(KID_AGES[0], KID_AGES[1]), role: 'child', haunt: null, outings: null, identity: { name, gender } };
    settleProfession(r, child);
    assignHealth(r, w.seed);
    remember(r, `lives at ${h.surname}`, w.gameDay);
    const childResident = appendResident(census, r);
    w.services?.pool?.refresh(childResident);
  }
}

/** The grown-ups at home with a kid (parents, grandparents): those they run to, and go home to. */
export const grownUps = (census: Census, kid: Resident): Resident[] =>
  census.residents.filter((r) => r.household === kid.household && grown(r));

/** Where a household's children go when nobody grown is left at home: to kin (their grandparents',
 *  an aunt's), else to the children's home (lifeEvents.ts takeIn; a grieving kid walks there). */
export function newHome(w: World, census: Census, h: Household): number | undefined {
  // (Never to a camp: world/camps.ts.)
  const takes = (id: number | undefined) => {
    const o = id ? census.households[id - 1] : undefined;
    return !!o && o.id !== h.id && !o.gone && !o.owner && w.city.lots[o.lot].use !== 'camp' && census.residents.some((r) => r.household === o.id && grown(r));
  };
  const kin = [h.from, ...census.households.filter((o) => o.from === h.id || (h.from && o.from === h.from)).map((o) => o.id)];
  return kin.find(takes) ?? careHousehold(w, census)?.id;
}

/** Whether a kid lives at the children's home. */
export const inCare = (w: World, census: Census, r: Resident): boolean => census.households[r.household - 1]?.lot === careLot(w);
