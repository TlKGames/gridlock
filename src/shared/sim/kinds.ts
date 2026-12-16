// What each movement kind can do, so systems ask "does it fly?" instead of naming a kind.
// `movement` picks the physics step (sim/physics.ts); these traits are what the rest of the
// engine (AI, combat, contacts, lifts, wanted) needs to know about it. A new kind is one entry.
import type { Movement, VehicleSpec } from '../packs/types';

export interface MovementTraits {
  /** Leaves the ground: has altitude, ignores roads and traffic, sets down on pads and roofs. */
  flies?: boolean;
  /** Lays skid marks and tire smoke when it slides (render/skids.ts). */
  skids?: boolean;
  /** Rolls tracks into lying snow, from its wheels or treads (render/snowTracks.ts). */
  marksSnow?: boolean;
  /** Lives on water: floats (sinks only once wrecked), meets only other boats and swimmers, and
   *  you get out only at the shore. */
  floats?: boolean;
  /** Runs on its own legs: no wheels drawn; its rider sits astride (drawn like a bike's). */
  legs?: boolean;
  /** Ridden astride (drawn at rider scale): bikes and horses. */
  astride?: boolean;
  /** Locks its wheels on the handbrake and slews round on them (sim/physics.ts stepHandbrake),
   *  unless it's a long rig that turns on its steering geometry (spec `minTurnRadius`). */
  handbrakeTurns?: boolean;
  /** Runs on a railway (systems/trains.ts moves it): no physics step, boarded only at a station. */
  rails?: boolean;
  /** Has a trunk you can get into when it's parked (server game/items). */
  trunk?: boolean;
  /** Moved by a system of its own (trains, airliners): no physics step, set where it is each tick. */
  scripted?: boolean;
  /** A tuning garage can fit parts that change how it drives (tires, engine, suspension: shared/garage.ts). */
  tunable?: boolean;
  /** Brought to its owner when they call for it (the phone's Cars app: server systems/carDelivery.ts). */
  called?: boolean;
  /** On skis and a track, made for snow (sim/sled.ts): it holds and flies along on snow, bogs
   *  down and grinds on bare ground, and kicks off the plowed berms into the air. No wheels drawn. */
  skis?: boolean;
  /** A road vehicle someone owns and parks in a space: a household's when found unowned, left in
   *  the space it stops in (server vehicleRegistry.ts). */
  parks?: boolean;
}

export const MOVEMENTS: Record<Movement, MovementTraits> = {
  wheels: { skids: true, marksSnow: true, handbrakeTurns: true, trunk: true, tunable: true, called: true, parks: true },
  bike: { astride: true, marksSnow: true, handbrakeTurns: true, called: true, parks: true },
  tracks: { marksSnow: true },
  rotor: { flies: true, called: true },
  boat: { floats: true },
  legs: { legs: true, astride: true, called: true },
  rail: { rails: true, scripted: true },
  plane: { flies: true },
  jet: { flies: true, scripted: true },
  sled: { skis: true, astride: true, marksSnow: true, handbrakeTurns: true, called: true, parks: true },
};

export const onRails = (spec: VehicleSpec): boolean => MOVEMENTS[spec.movement].rails === true;
export const isScripted = (spec: VehicleSpec): boolean => MOVEMENTS[spec.movement].scripted === true;
export const isJet = (spec: VehicleSpec): boolean => spec.movement === 'jet';
export const hasTrunk = (spec: VehicleSpec): boolean => MOVEMENTS[spec.movement].trunk === true;
export const tunable = (spec: VehicleSpec): boolean => MOVEMENTS[spec.movement].tunable === true && !spec.gaits;

export const onLegs = (spec: VehicleSpec): boolean => MOVEMENTS[spec.movement].legs === true;
export const astride = (spec: VehicleSpec): boolean => MOVEMENTS[spec.movement].astride === true;

export const flies = (spec: VehicleSpec): boolean => MOVEMENTS[spec.movement].flies === true;
export const floats = (spec: VehicleSpec): boolean => MOVEMENTS[spec.movement].floats === true;
export const skids = (spec: VehicleSpec): boolean => MOVEMENTS[spec.movement].skids === true;
export const marksSnow = (spec: VehicleSpec): boolean => MOVEMENTS[spec.movement].marksSnow === true;
export const onSkis = (spec: VehicleSpec): boolean => MOVEMENTS[spec.movement].skis === true;
export const parks = (spec: VehicleSpec): boolean => MOVEMENTS[spec.movement].parks === true;
export const handbrakeTurns = (spec: VehicleSpec): boolean => MOVEMENTS[spec.movement].handbrakeTurns === true && !spec.minTurnRadius;

/** Brought to you when you call for it (the phone's Cars app): a car, truck, bike or helicopter, a
 *  rig or a team with what it pulls, or a trailer or wagon left standing. Not a horse: it comes to
 *  your whistle (server systems/horseboxes.ts storedHorse). */
export const callable = (spec: VehicleSpec): boolean => !spec.comesWhenCalled && MOVEMENTS[spec.movement].called === true;
/** Called for, it's driven up the road (it has a driver's seat and goes, on the ground); else it's
 *  dropped off in a space near you. */
export const drivenUp = (spec: VehicleSpec): boolean => spec.seats > 0 && spec.maxSpeed > 0 && !flies(spec);
