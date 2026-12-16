// The airport's aircraft and ground crew (PLAN.md airport slice 3). Airliners are flown by the
// airport's timetable (movement 'jet', server systems/airliners.ts): never in traffic, never for sale,
// nobody gets in; one per airline, its livery the color. The tug, baggage tractor and fuel truck
// work the stands. They follow every other vehicle in the list, so no saved index moves (vehicles.ts).
import type { Part, VehicleSpec } from '../../shared/packs/types';
import { b, cabMirrors, p, pair } from './modelParts';

/** A narrow-body twinjet: white with its airline's tail and cheatline (`body`); the wings are drawn
 *  out past the fuselage's width (its width is the fuselage, all that collides). Gear down. */
function airliner(): Part[] {
  return [
    // Fuselage: the nose rounding down to the chin, the tail cone sweeping up.
    p([[-0.5, 0.42], [-0.36, 0.17], [0.4, 0.16], [0.46, 0.2], [0.5, 0.3], [0.48, 0.4], [0.42, 0.5], [-0.34, 0.5], [-0.5, 0.47]], -0.5, 0.5, 'white'),
    b(-0.37, 0.41, -0.505, 0.505, 0.24, 0.27, 'body'),          // cheatline
    b(-0.3, 0.38, -0.505, 0.505, 0.36, 0.39, 'dark'),           // cabin windows
    b(0.43, 0.47, -0.32, 0.32, 0.4, 0.45, 'glass'),             // flight deck
    ...pair(0.33, 0.36, 0.5, 0.505, 0.21, 0.37, 'trim'),        // front doors
    // Fin and tailplane.
    p([[-0.5, 0.46], [-0.37, 0.5], [-0.43, 1], [-0.5, 1]], -0.06, 0.06, 'body'),
    ...pair(-0.5, -0.41, 0.06, 1.7, 0.44, 0.46, 'white'),
    // Wings, stepped back along the sweep and up with the dihedral (a baggage tractor fits under
    // them); winglets in the airline's color.
    ...pair(-0.02, 0.14, 0.5, 1.6, 0.2, 0.23, 'white'),
    ...pair(-0.08, 0.07, 1.6, 3, 0.22, 0.25, 'white'),
    ...pair(-0.14, -0.02, 3, 4.4, 0.24, 0.27, 'white'),
    ...pair(-0.15, -0.08, 4.4, 4.5, 0.24, 0.4, 'body'),
    // Engines slung under the wings.
    ...pair(0.04, 0.2, 1.55, 2.35, 0.07, 0.21, '#b9bec4'),
    ...pair(0.195, 0.205, 1.65, 2.25, 0.09, 0.19, 'dark'),
    // Gear: the nose leg, the mains under the wing roots.
    b(0.35, 0.38, -0.08, 0.08, 0, 0.16, 'tire'),
    ...pair(-0.05, 0.02, 0.35, 0.75, 0, 0.16, 'tire'),
    // Landing lights in the wing roots; the beacon on the tail.
    ...[-1, 1].map((s) => b(0.12, 0.15, s > 0 ? 0.55 : -0.7, s > 0 ? 0.7 : -0.55, 0.16, 0.19, 'headlight', 'headlight')),
    b(-0.5, -0.49, -0.05, 0.05, 0.47, 0.5, 'taillight', 'taillight'),
  ];
}

/** A pushback tug: long, low and heavy, a cab at the back. */
const tug = (): Part[] => [
  ...cabMirrors(-0.2, 0.70, -0.46, 0.06),
  b(-0.5, 0.5, -0.5, 0.5, 0.18, 0.62, 'body'),
  b(-0.48, -0.18, -0.46, 0.06, 0.62, 0.98, 'glass'),
  b(-0.48, -0.18, -0.46, 0.06, 0.98, 1, 'body'),
  b(0.48, 0.52, -0.2, 0.2, 0.3, 0.42, 'dark'),                  // tow bar's pin
  ...pair(0.46, 0.5, 0.3, 0.44, 0.45, 0.55, 'headlight'),
];

/** A baggage tractor: a seat and a canopy on a short chassis. */
const baggage = (): Part[] => [
  b(-0.5, 0.5, -0.5, 0.5, 0.2, 0.45, 'body'),
  b(-0.3, 0.05, -0.4, 0.4, 0.45, 0.62, 'dark'),                 // seat
  ...pair(-0.42, -0.36, 0.42, 0.48, 0.45, 0.96, 'trim'),         // canopy posts
  ...pair(0.08, 0.14, 0.42, 0.48, 0.45, 0.96, 'trim'),
  b(-0.44, 0.16, -0.5, 0.5, 0.96, 1, 'body'),
  b(-0.53, -0.5, -0.1, 0.1, 0.25, 0.35, 'dark'),                // hitch
];

/** A fuel truck: cab forward, the tank behind, the hose reel at the back. */
const bowser = (): Part[] => [
  ...cabMirrors(0.45, 0.62, -0.5, 0.5),
  b(0.22, 0.5, -0.5, 0.5, 0.12, 0.5, 'body'),
  b(0.22, 0.5, -0.5, 0.5, 0.74, 0.78, 'body'),
  b(0.22, 0.24, -0.5, 0.5, 0.5, 0.74, 'body'),
  ...pair(0.48, 0.5, 0.45, 0.5, 0.5, 0.74, 'body'),
  b(0.488, 0.495, -0.45, 0.45, 0.5, 0.74, 'glass'),
  ...pair(0.24, 0.48, 0.485, 0.495, 0.5, 0.74, 'glass'),
  b(-0.5, 0.18, -0.5, 0.5, 0.12, 0.26, 'dark'),                 // chassis
  p([[-0.48, 0.26], [0.16, 0.26], [0.18, 0.5], [0.16, 0.9], [-0.48, 0.9], [-0.5, 0.58]], -0.48, 0.48, '#e8e8e2'),
  b(-0.3, 0.1, -0.485, 0.485, 0.5, 0.58, 'body'),               // the band around the tank
  b(-0.53, -0.48, -0.3, 0.3, 0.3, 0.6, '#3a3c40'),               // hose reel
  ...pair(0.49, 0.51, 0.3, 0.44, 0.2, 0.3, 'headlight'),
];

const jet = { movement: 'jet', length: 34, width: 3.8, height: 11, mass: 60000, maxSpeed: 80, accel: 3, brake: 5, reverse: 1.5, grip: 50,
  turnRate: 0.4, turnIn: 0, hp: 100000, seats: 0, armored: true, price: 0, roles: [] as string[], model: airliner() } as const;
const crew = { movement: 'wheels', horn: 'horn_air', engine: 'engine_diesel', mass: 4000, brake: 12, reverse: 4, grip: 8, turnRate: 1.8, turnIn: 0.25, hp: 600,
  seats: 1, price: 0, roles: [] as string[] } as const;

export const AIRPORT_VEHICLES: VehicleSpec[] = [
  { ...jet, roles: [], id: 'airliner_gannet', name: 'Gannet Air', colors: [6] },
  { ...jet, roles: [], id: 'airliner_coastal', name: 'Coastal Airways', colors: [5] },
  { ...jet, roles: [], id: 'airliner_evergreen', name: 'Evergreen', colors: [8] },
  { ...crew, roles: [], id: 'pushback_tug', name: 'Pushback Tug', length: 6.2, width: 2.7, height: 1.9, mass: 18000, maxSpeed: 9, accel: 2.5, colors: [11], eye: { x: -1.95, y: -0.52, z: 1.53 }, model: tug() },
  { ...crew, roles: [], id: 'baggage_tractor', name: 'Baggage Tractor', length: 3, width: 1.5, height: 2, mass: 1800, maxSpeed: 9, accel: 4, colors: [12], eye: { x: -0.34, y: 0, z: 1.60 }, model: baggage() },
  { ...crew, roles: [], id: 'fuel_bowser', name: 'Fuel Truck', length: 9, width: 2.5, height: 3.2, mass: 14000, maxSpeed: 14, accel: 3, seats: 2, colors: [7], eye: { x: 3.25, y: -0.56, z: 2.15 }, model: bowser() },
];

// High-wing, single-seat club trainer. Gear and struts belong to the aircraft
// model. The swept wing tips extend beyond the fuselage collision box.
export const TRAINER: VehicleSpec = {
  id: 'trainer', name: 'Skylark Trainer', movement: 'plane', length: 8.2, width: 2.2, height: 2.8,
  mass: 810, maxSpeed: 56, accel: 6, brake: 9, reverse: 0, grip: 10, turnRate: .62, turnIn: .15,
  hp: 320, seats: 1, price: 0, colors: [6], roles: [], eye: { x: .95, y: 0, z: 1.66 },
  engine: 'engine_car',
  model: [
    p([[-.49,.48],[-.07,.24],[.36,.24],[.47,.35],[.43,.5],[.17,.52],[-.38,.55]],-.29,.29,'white'),
    p([[-.46,.48],[.42,.29],[.45,.34],[-.4,.52]],-.30,.30,'#d43e25'),
    p([[-.18,.5],[-.065,.71],[.105,.71],[.22,.5]],-.28,.28,'glass'),
    ...pair(.04,.055,.28,.295,.49,.72,'white'),
    b(-.1,.11,-2.42,2.42,.71,.75,'white'),
    ...pair(-.1,.11,2.14,2.43,.7,.76,'#d43e25'),
    ...pair(-.47,-.35,.12,.93,.51,.55,'white'),
    p([[-.49,.52],[-.47,.99],[-.418,.99],[-.32,.52]],-.04,.04,'#d43e25'),
    b(-.48,-.415,-.045,.045,.8,.85,'white'),
    ...pair(-.04,-.015,.32,.36,.08,.33,'dark'),
    ...pair(-.075,.02,.33,.43,0,.135,'tire'),
    b(.34,.362,-.025,.025,.05,.28,'dark'),
    b(.31,.395,-.04,.04,0,.13,'tire'),
    b(.45,.49,-.065,.065,.35,.45,'dark'),
    b(.47,.485,-.026,.026,.075,.735,'black'),
    b(.48,.5,-.045,.045,.36,.44,'#e2502f'),
  ],
};

// Job fleet only. Keep these at the tail of the catalogue to preserve saved indices.
export const FLIGHT_PLANES: VehicleSpec[] = [
  {...TRAINER,id:'charter-plane',name:'Skylark Sightseer',seats:2,
    model:[...TRAINER.model!, ...pair(-.1,.11,1.7,2.12,.705,.755,'#2274aa')]},
  {...TRAINER,id:'cargo-plane',name:'Skylark Courier',
    model:[...TRAINER.model!, ...pair(-.1,.11,1.7,2.12,.705,.755,'#f3af26'),
      ...[-.24,-.13,-.02].map(x=>b(x,x+.10,-.24,.24,.14,.31,'#be8645'))]},
];
