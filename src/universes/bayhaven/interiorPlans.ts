import type { InteriorLayout, InteriorPlan } from '../../shared/packs/types';
import { CIVIC_PLANS } from './civicPlans';
import { JAIL_PLAN } from './jailPlan';
import { PRISON_PLAN } from './prisonPlan';
import { RACE_OFFICE_PLAN } from './speedway';
import { STRIP_CLUBS } from './stripClubs';

// Hand-made ground floors (shared/world/interiors.ts places them behind the street door). Meters:
// `a` across from the left, `d` in from the front wall (its outside face); rects are [a0, a1, d0, d1].

export const INTERIOR_PLANS: Partial<Record<InteriorLayout, InteriorPlan>> = {
  // Harbor Trust: a lobby with benches, the tellers' counter (a staff gap at the left end), the
  // manager's office behind, and the vault in the back right behind a thick wall and a steel door.
  bank: {
    w: 14, d: 15,
    walls: [
      { r: [0.3, 1.3, 10.4, 10.7], h: 2.8 }, { r: [2.5, 7.2, 10.4, 10.7], h: 2.8 },   // partition, door at 1.3-2.5
      { r: [7.2, 7.8, 10.4, 11.6], h: 3.2 }, { r: [7.2, 7.8, 13.2, 14.7], h: 3.2 },   // vault wall (door at 11.6-13.2)
      { r: [7.2, 13.7, 10.4, 11.0], h: 3.2 },                                          // vault front wall
    ],
    props: [
      { r: [1.5, 13.7, 7.0, 7.8], h: 1.15, kind: 'counter' },
      { r: [1.0, 3.2, 2.6, 3.1], h: 0.5, kind: 'bench' }, { r: [10.8, 13.0, 2.6, 3.1], h: 0.5, kind: 'bench' },
      { r: [2.0, 4.2, 12.6, 13.4], h: 0.8, kind: 'desk' },
      { r: [8.2, 13.3, 14.0, 14.6], h: 2.2, kind: 'rack' },
    ],
    counter: [7, 6.1],
    clerk: [7, 8.9],
    guards: [{ at: [12.4, 1.6], arch: 'guard' }],
    vault: { door: [7.2, 7.8, 11.6, 13.2], room: [7.8, 13.7, 11.0, 14.7], cash: [[9, 11.9], [10.7, 11.9], [12.4, 11.9], [9, 13.2], [10.7, 13.2], [12.4, 13.2]] },
  },
  // The Golden Anchor: a gaming floor. Slot machines down the left wall, the tables in the middle
  // (roulette, craps, two blackjack, two hold'em), the bar on the right, the cashier's cage at the
  // back behind its counter. world/tables.ts gives each table and machine its game, in this order.
  casino: {
    casinoVault: { box: [1.3, 3.7, 18.4, 19.5], at: [2.5, 17.55] },
    w: 24, d: 20,
    walls: [
      { r: [0.3, 2.2, 15.4, 15.7], h: 2.8 }, { r: [7.95, 8.4, 15.4, 15.7], h: 2.8 }, { r: [8.1, 8.4, 15.7, 19.7], h: 2.8 }, // staff opening beside the cashier window
    ],
    props: [
      ...[3, 4.6, 6.2, 7.8, 9.4, 11.0, 12.6].map((d) => ({ r: [0.4, 1.3, d, d + 1.0] as [number, number, number, number], h: 1.7, kind: 'slots' as const })),
      { r: [4.6, 7.6, 4.6, 6.2], h: 0.85, kind: 'table' },   // roulette
      { r: [10.4, 14.0, 4.6, 6.4], h: 0.85, kind: 'table' }, // craps
      { r: [16.8, 19.0, 4.6, 5.9], h: 0.85, kind: 'table' }, // blackjack
      { r: [16.8, 19.0, 10.2, 11.5], h: 0.85, kind: 'table' }, // blackjack
      { r: [4.6, 7.2, 10.6, 12.1], h: 0.8, kind: 'table' },  // hold'em
      { r: [10.8, 13.4, 10.8, 12.3], h: 0.8, kind: 'table' }, // high-limit hold'em
      { r: [21.6, 23.6, 3.0, 12.5], h: 1.1, kind: 'bar' },
      { r: [2.2, 6.4, 15.2, 15.7], h: 1.15, kind: 'counter' }, // the cage's window
    ],
    counter: [4.3, 14.4],
    clerk: [4.3, 16.6],
    guards: [{ at: [12, 2.0], arch: 'guard' }, { at: [20, 15.5], arch: 'guard' }],
  },
  // Police precinct: a waiting area, the front desk with the desk sergeant, three locked barred cells
  // along the back (a town without a jail keeps its prisoners in them: Redrock's sheriff), and an office.
  precinct: {
    w: 18, d: 10.5,
    walls: [
      // The walls beside and between the cells.
      { r: [0, 0.3, 7.1, 10.5], h: 2.6 },
      { r: [3.4, 3.6, 7.3, 10.2], h: 2.6 }, { r: [6.6, 6.8, 7.3, 10.2], h: 2.6 }, { r: [9.8, 10.0, 7.1, 10.2], h: 2.6 },
      { r: [10.0, 11.2, 7.1, 7.3], h: 2.8 }, { r: [12.4, 17.7, 7.1, 7.3], h: 2.8 },  // office wall, door at 11.2-12.4
    ],
    props: [
      { r: [0.3, 9.8, 7.12, 7.28], h: 2.6, kind: 'bars' },   // the cells' fronts, locked
      { r: [5.0, 13.0, 4.5, 5.3], h: 1.1, kind: 'counter' },
      { r: [0.6, 1.1, 1.4, 4.4], h: 0.5, kind: 'bench' }, { r: [16.9, 17.4, 1.4, 4.4], h: 0.5, kind: 'bench' },
      { r: [0.6, 2.6, 9.4, 9.9], h: 0.45, kind: 'bench' }, { r: [3.9, 5.9, 9.4, 9.9], h: 0.45, kind: 'bench' }, { r: [7.1, 9.1, 9.4, 9.9], h: 0.45, kind: 'bench' },
      { r: [13.0, 15.0, 8.6, 9.4], h: 0.8, kind: 'desk' }, { r: [15.6, 17.6, 7.6, 8.1], h: 1.9, kind: 'shelf' },
    ],
    counter: [9, 3.7],
    clerk: [9, 6.2],
    clerkArch: 'cop',
    cells: [[0.3, 3.4, 7.3, 10.2], [3.6, 6.6, 7.3, 10.2], [6.8, 9.8, 7.3, 10.2]],
  },
  jail: JAIL_PLAN,
  prison: PRISON_PLAN,
  race_office: RACE_OFFICE_PLAN,
  // A vet's office: the waiting room out front (a bench down the left wall, a rack of pet food
  // against the partition), the front desk on the right with the receptionist behind it, and the
  // consulting room behind the partition (its doorway on the left): the steel exam table with the vet
  // behind it and the nurse at its side, a desk and the medicine shelves. All three are census hires
  // (professions.ts), on their shifts.
  vet: {
    w: 10, d: 10.5,
    floor: '#d8d9d2', wall: '#e4eee8',
    walls: [
      { r: [0.3, 1.4, 6.6, 6.9], h: 2.8 }, { r: [2.6, 9.7, 6.6, 6.9], h: 2.8 },   // partition, doorway at 1.4-2.6
    ],
    props: [
      { r: [6.4, 9.0, 3.8, 4.4], h: 1.1, kind: 'counter' },                        // the front desk
      { r: [6.4, 9.7, 6.15, 6.6], h: 1.8, kind: 'shelf' },                         // files behind it
      { r: [0.5, 1.0, 1.2, 4.6], h: 0.5, kind: 'bench' },                          // waiting
      { r: [3.2, 4.8, 6.15, 6.6], h: 1.5, kind: 'shelf', color: '#c9a86a' },       // pet food for sale
      { r: [4.2, 6.0, 8.0, 8.8], h: 0.9, kind: 'table', color: '#b8bec4' },        // the exam table
      { r: [6.8, 9.6, 9.75, 10.15], h: 1.9, kind: 'shelf', color: '#e8ecef' },     // medicines
      { r: [0.5, 2.0, 9.4, 10.1], h: 0.78, kind: 'desk' },
    ],
    counter: [7.7, 3.1],
    clerk: [7.7, 5.3],
    clerkArch: 'vet_reception',
    guards: [
      { at: [5.1, 9.5], arch: 'vet', look: [5.1, 8.4], job: { profession: 'vet' } },
      { at: [3.5, 8.4], arch: 'vet_nurse', look: [5.1, 8.4], job: { profession: 'vet_nurse' } },
    ],
  },
  ...STRIP_CLUBS,
  ...CIVIC_PLANS,
};
