import type { InteriorPlan, ServiceSpec } from '../../shared/packs/types';

// Saltmarsh Motor Speedway, out on the coastal flats of the east country on the plot kept for it
// (country.ts RESERVES `speedway`; world/circuit.ts lays it out; docs/SPEEDWAY.md has the design).
// A banked oval for stock cars, and two road courses sharing its straights: the Infield Course
// (open-wheel) and the Grand Prix Course (GT), which loops out behind the back stretch. Our own name
// and colors: deep teal and signal orange. Frame: `u` along the oval (0 at the start/finish line),
// `w` across it, + toward the front stretch. Along the oval (m from the line, counterclockwise):
// turn 1 starts at 200, the back stretch runs 671-1071, turn 3 starts at 1071, the lap is 1742.
export const SPEEDWAYS: ServiceSpec[] = [
  { id: 'speedway', name: 'Saltmarsh Motor Speedway', verb: 'raceway', zones: ['farmland'], count: 1, sign: '#1f5d63', signText: 'SALTMARSH',
    late: true, interior: 'race_office', jobs: 4, counterHours: 'extended',
    circuit: {
      reserve: 'speedway',
      oval: { name: 'Saltmarsh Oval', straight: 400, radius: 150, width: 20, bank: 0.29, ease: 40 },
      kind: 'stock',
      courses: [
        // Off the banking at turn 2's exit into the infield: a long run east, a hairpin, the esses
        // around the pylon's lawn, the long sweeper and back onto the back stretch.
        { name: 'Infield Course', kind: 'open', width: 14, legs: [
          { oval: [0, 530] },
          { via: [[-240, -108, 20], [-130, -108, 25], [-92, -70, 14], [-92, 5, 18], [-45, 38, 14], [5, 8, 12], [45, 38, 12],
            [95, 25, 18], [128, -40, 30], [118, -105, 22], [138, -140, 12]] },
          { oval: [1015, 0] },
        ] },
        // Out through the back stretch's wall early on: a fast kink, a chicane and a sweep back in
        // before turn 3.
        { name: 'Grand Prix Course', kind: 'gt', width: 14, legs: [
          { oval: [0, 731] },
          { via: [[-105, -172, 18], [-50, -245, 30], [20, -275, 25], [60, -262, 10], [80, -282, 10], [120, -250, 20], [138, -175, 12]] },
          { oval: [1021, 0] },
        ] },
      ],
      wall: { gap: 2, h: 1.2, color: '#d9d9d4', fence: 4.5 },
      gaps: [[722, 778], [990, 1035]],
      pit: { offset: 6, width: 12, wall: 1.0, run: 215, boxes: [-170, 160] },
      // The control tower, the race office in its base, at turn 4's end of pit road.
      office: { at: [186, 103], size: [34, 30], h: 24, wall: '#e8e6df', roof: '#1f5d63' },
      buildings: [
        // The pit garages: a long row of bays onto pit road.
        { id: 'pit_garages', at: [-5, 104], size: [330, 28], h: 6.5, wall: '#d8d8d2', roof: '#1f5d63' },
        // The grandstands along the front stretch, in three sections.
        { id: 'grandstand', at: [-150, 188], size: [130, 40], h: 18, wall: '#c9cdd0', roof: '#1f5d63', kind: 'stand' },
        { id: 'grandstand', at: [0, 188], size: [130, 40], h: 18, wall: '#c9cdd0', roof: '#1f5d63', kind: 'stand' },
        { id: 'grandstand', at: [150, 188], size: [130, 40], h: 18, wall: '#c9cdd0', roof: '#1f5d63', kind: 'stand' },
      ],
      tires: { turn: 0.25, color: '#202224' },
      pylon: { at: [0, 66], base: 6, h: 30, color: '#1f5d63', face: '#101214' },
      colors: { asphalt: '#3a3c3f', apron: '#5c5f62', infield: '#6f8d4a', paddock: '#55585c', lines: '#f2f2ee', accent: '#e8742a', name: 'SALTMARSH' },
      // Races: come without a car and the speedway lends one (a Brute on the oval, a Spyder on the
      // Infield Course, an Arrow GT on the Grand Prix Course); the field is made up from the regulars.
      racing: {
        classes: [
          { id: 'stock', name: 'Stock', maxRating: 240 },
          { id: 'sport', name: 'Sport', maxRating: 265 },
          { id: 'open', name: 'Open' },
        ],
        cars: { stock: 'muscle', open: 'roadster', gt: 'sports' },
        driver: 'mechanic',
        names: ['Dale Rourke', 'Wade Pruitt', 'Cass Delmonte', 'Tommy Varga', 'Rhonda Kell', 'Buck Lassiter', 'Nina Szabo',
          'Earl Fontaine', 'Jojo Mares', 'Lyle Becker', 'Vic Amato', 'Darla Pike'],
        field: 8, laps: [3, 5, 10], prize: 400, purse: [1, 0.5, 0.25], open: 60,
      },
    } },
];

/** The race office in the control tower's base: the entries counter, the timing desk, trophies along
 *  the side wall, benches for whoever's waiting to race. Meters, as interiorPlans.ts. */
export const RACE_OFFICE_PLAN: InteriorPlan = {
  w: 30, d: 26, floor: '#5f6366', wall: '#e8e6df',
  walls: [
    // The timing room at the back, its wall open in the middle.
    { r: [0, 12, 17, 17.2] }, { r: [18, 30, 17, 17.2] },
  ],
  props: [
    { r: [9, 21, 6, 6.7], h: 1.1, kind: 'counter', color: '#1f5d63' },
    { r: [2, 8, 20, 21], h: 0.8, kind: 'desk' }, { r: [22, 28, 20, 21], h: 0.8, kind: 'desk' },
    { r: [11, 19, 24.5, 25.5], h: 2.2, kind: 'shelf', color: '#2a2c2f' },
    { r: [28.6, 29.4, 2, 14], h: 1.9, kind: 'shelf', color: '#c8a24a' },
    { r: [0.6, 1.3, 2, 9], h: 0.5, kind: 'bench' }, { r: [0.6, 1.3, 10, 15], h: 0.5, kind: 'bench' },
  ],
  counter: [15, 5.2],
  clerk: [15, 7.6],
  clerkArch: 'clerk',
  guards: [
    { at: [5, 19.5], arch: 'clerk', look: [5, 22] },
    { at: [25, 19.5], arch: 'clerk', look: [25, 22] },
  ],
};
