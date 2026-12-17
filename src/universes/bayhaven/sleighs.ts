// Matches art/specs/vehicles.json and art/sleigh.py. Each harness stays on its
// horses when the driver disconnects the runners. A bare team seats only its rider.
import type { Part, VehicleSpec } from '../../shared/packs/types';
import { COATS } from './palette';

function sleigh(pair: boolean): VehicleSpec[] {
  const id = pair ? 'bob_sleigh' : 'cutter_sleigh';
  const name = pair ? 'Bobsleigh' : 'Cutter';
  const hitch = pair ? 1.2 : 1;
  const length = pair ? 3.6 : 2.3;
  const model: Part[] = [{ x: [-0.5, 0.5], y: [-0.5, 0.5], z: [0.25, 0.55], paint: pair ? '#285942' : '#a62c28' }];
  const trailer = { length, width: pair ? 1.6 : 1.2, height: pair ? 1.4 : 1.3, hitch, axle: length * 0.66, model };
  // Saddle coordinates relative to the team with the runners straight.
  const bench = (at: number, z: number) => [-1, 1].map(side =>
    ({ x: at - length / 2 - hitch, y: side * (pair ? 0.33 : 0.22), z, lean: 0 }));
  const saddles = pair ? [...bench(1.15, 1.05), ...bench(0.2, 0.92), ...bench(-0.9, 0.92)] : bench(-0.52, 0.7);
  const team: VehicleSpec = {
    id: id + '_team', name: name + ' harness', bodyModelId: id, movement: 'legs', material: 'flesh',
    length: pair ? 2.8 : 2.5, width: pair ? 1.7 : 0.8, height: pair ? 1.72 : 1.7, mass: pair ? 1200 : 600,
    hp: pair ? 430 : 260, seats: 1, openTop: true, price: 0, roles: ['sleighTeam'], colors: [COATS.bay, COATS.black],
    stamina: { gallop: 30, recover: 0.8 }, maxSpeed: 10, accel: 3, brake: 10, reverse: 1, grip: 10, turnRate: 1.2,
    gaits: { walk: 1.6, trot: 3.5, canter: 5.5, gallop: 10, accel: 3, slow: 4, turnSlow: 1.2, turnFast: 0.55, back: 1 },
    model: [{ x: [-0.38, 0.38], y: [-0.4, 0.4], z: [0.4, 0.8], paint: 'body' }],
    saddles: [{ x: -0.1, y: pair ? -0.42 : 0, z: 1.3, lean: 0.05 }],
  };
  const wagon: VehicleSpec = {
    id: id + '_trailer', name: name + ' (parked)', hitchAs: id, movement: 'legs', material: 'wood',
    length, width: trailer.width, height: trailer.height, mass: pair ? 450 : 180, maxSpeed: 1, accel: 0,
    brake: 6, reverse: 0, grip: 12, turnRate: 0, hp: team.hp, seats: 0, price: 0, colors: team.colors, roles: [], model,
  };
  return [{ ...team, id, name, trailer, runners: true, saddles, seats: saddles.length,
    hitch: { team: team.id, wagon: wagon.id } }, team, wagon];
}

export const SLEIGHS = [...sleigh(false), ...sleigh(true)];
