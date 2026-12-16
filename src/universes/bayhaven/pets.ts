// Animals that live in people's yards, not the zoo: a dog (a guard dog a story mission puts out,
// story/verbs/guard.ts). On the engine's mounts like the zoo's animals (`legs`, `flesh`), but nobody
// rides it and it doesn't graze: the mission moves it. Box model in fractions of its size (x along,
// + the head end; y across; z up), legs tagged so the gait swings them.
import type { Paint, Part, VehicleSpec } from '../../shared/packs/types';

const b = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, paint: Paint, tag?: Part['tag']): Part =>
  ({ x: [x0, x1], y: [y0, y1], z: [z0, z1], paint, ...(tag ? { tag } : {}) });

const NOSE = '#2a1e16', COLLAR = '#c0392b';

/** A stocky yard dog: barrel body, a broad head, ears up, a tail up, a red collar. */
const dog = (): Part[] => [
  b(-0.4, 0.22, -0.46, 0.46, 0.42, 0.78, 'body'),
  b(0.14, 0.32, -0.4, 0.4, 0.5, 0.86, 'body'),
  b(0.18, 0.28, -0.42, 0.42, 0.76, 0.82, COLLAR),
  b(0.28, 0.46, -0.36, 0.36, 0.7, 0.96, 'body'),
  b(0.44, 0.54, -0.2, 0.2, 0.72, 0.84, 'body'), b(0.52, 0.56, -0.1, 0.1, 0.78, 0.84, NOSE),
  b(0.3, 0.36, -0.36, -0.18, 0.94, 1.0, 'body'), b(0.3, 0.36, 0.18, 0.36, 0.94, 1.0, 'body'),
  // Brows and cheek markings, a chest bib, and a raised, stepped tail.
  b(0.38, 0.44, -0.37, 0.37, 0.84, 0.9, NOSE),
  b(0.45, 0.54, -0.21, 0.21, 0.71, 0.8, '#f2d9ae'),
  b(0.24, 0.325, -0.3, 0.3, 0.51, 0.72, '#f2d9ae'),
  b(-0.49, -0.39, -0.09, 0.09, 0.68, 0.8, 'body'),
  b(-0.54, -0.46, -0.08, 0.08, 0.76, 0.94, 'body'),
  b(-0.54, -0.46, -0.08, 0.08, 0.94, 1.0, '#f2d9ae'),
  b(0.12, 0.2, -0.36, -0.24, 0, 0.46, 'body', 'leg_fl'), b(0.12, 0.2, 0.24, 0.36, 0, 0.46, 'body', 'leg_fr'),
  b(-0.32, -0.24, -0.36, -0.24, 0, 0.46, 'body', 'leg_rl'), b(-0.32, -0.24, 0.24, 0.36, 0, 0.46, 'body', 'leg_rr'),
];

export const PETS: VehicleSpec[] = [
  { id: 'dog', name: 'Dog', movement: 'legs', material: 'flesh', openTop: true, seats: 0, price: 0, roles: [], comesWhenCalled: false,
    length: 1.0, width: 0.34, height: 0.72, mass: 30, hp: 60, brake: 10, reverse: 0.6, grip: 10, colors: [13],
    // Walk, trot, canter (a shade quicker than you can run), gallop; quick on its feet.
    gaits: { walk: 1.3, trot: 3.2, canter: 6.9, gallop: 8.5, accel: 9, slow: 13, turnSlow: 6, turnFast: 3.2, back: 0.6 },
    maxSpeed: 8.5, accel: 9, turnRate: 6, model: dog() },
];
