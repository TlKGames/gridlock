// What each service verb is, in one place. Verbs are engine behavior (packs pick a verb for each
// service); these traits say how a verb's place is laid out and used, so world generation, the
// renderer and the client's interaction all agree. A new verb is one entry here.
import type { ServiceVerb } from './packs/types';

export interface VerbTraits {
  /** Where it goes: a building lot facing a street (`storefront`), a gas-station `forecourt`, an
   *  open lot cleared of its building (`clearing`: helipads), a compound's pad lot (`compound`), or
   *  `grounds` fenced off a park, its gate on the street (world/grounds.ts: a zoo's pens). */
  site: 'storefront' | 'forecourt' | 'clearing' | 'compound' | 'grounds';
  /** A vehicle pad is carved out in front of the building (the lot must be deep enough). */
  pad?: boolean;
  /** The storefront is a wide garage door rather than a shop door. */
  garage?: boolean;
  /** Parts fitting at a shop pad or a circuit's marked pit boxes. */
  tunes?: 'shop' | 'pit';
  /** Works by being there (the server handles it); there's nothing to press E for. */
  automatic?: boolean;
  /** Its pad can be used from the driver's seat (and on foot, close up). */
  driveUp?: boolean;
  /** E opens the shop pane on its stock (a showroom / counter with goods). */
  shop?: boolean;
  /** Its counter posts bail for whoever in the game is doing time (server systems/bail.ts). */
  bail?: boolean;
  /** Its counter enters races on its circuit (server systems/races.ts, client hud/raceRows.ts). */
  races?: boolean;
}

export const VERBS: Record<ServiceVerb, VerbTraits> = {
  gunshop: { site: 'storefront', shop: true },
  dealer: { site: 'storefront', pad: true, garage: true, driveUp: true, shop: true },
  respray: { tunes: 'shop', site: 'storefront', pad: true, garage: true, automatic: true },
  // Drive onto the pad and choose what to fix (client hud/places.ts, server systems/mechanic.ts).
  mechanic: { site: 'storefront', pad: true, garage: true, driveUp: true },
  chopshop: { site: 'storefront', pad: true, garage: true, automatic: true },
  hospital: { site: 'storefront', pad: true },
  police: { site: 'storefront', pad: true, garage: true, automatic: true },
  fire: { site: 'storefront', pad: true, garage: true },
  military: { site: 'compound', automatic: true },
  helipad: { site: 'clearing', automatic: true },
  bank: { site: 'storefront' },
  gas: { site: 'forecourt', automatic: true },
  // A walk-in gaming floor: you play at its tables (world/tables.ts), not a counter.
  casino: { site: 'storefront', automatic: true },
  // A distribution warehouse: loading bays onto its yard, its vans out on rounds (systems/stationFleet.ts).
  depot: { site: 'storefront', pad: true, garage: true, automatic: true },
  // A walk-in counter that buys what you've found or taken (RULES.fenceAt) and sells what packs stock there.
  pawnshop: { site: 'storefront' },
  // Walk in at the gate and look: its pens are kept stocked (server systems/population.ts).
  zoo: { site: 'grounds', automatic: true },
  // Walk in to the front desk and look down the cell block; prisoners serve their time in its cells.
  jail: { site: 'storefront', automatic: true },
  // A horse ranch (world/ranch.ts): paddocks kept stocked, and its `stock` of horses sold at the
  // barn's door like a dealer's cars, delivered in the yard.
  ranch: { site: 'grounds' },
  // A rendering works (world/knacker.ts): its pasture kept stocked, and an animal ridden up to the
  // gate sold for what's in it (ServiceSpec.knacker, server systems/knacker.ts).
  knacker: { site: 'grounds', driveUp: true },
  // A feed & tack store (ServiceSpec.saddlery): ride your horse up to its yard to fit tack and
  // buy goods for it (server systems/tack.ts).
  saddlery: { site: 'storefront', pad: true, driveUp: true },
  // Civic offices (packs/types.ts ServiceVerb): walk in and look round; their business is done with
  // whoever's at the counter (the court's clerk: server court dates and fines).
  court: { site: 'storefront', automatic: true },
  city_hall: { site: 'storefront', automatic: true },
  post_office: { site: 'storefront', automatic: true },
  newspaper: { site: 'storefront', automatic: true },
  // The bondsman's counter: who in the game is doing time, and their bail (server systems/bail.ts).
  bail_bonds: { site: 'storefront', bail: true },
  lawyer: { site: 'storefront', automatic: true },
  // A junkyard (world/junkyard.ts): walk in at the gate and look round its wrecks.
  junkyard: { site: 'grounds', automatic: true },
  // Where kids are (server kidLife.ts): nothing to do there but see them.
  school: { site: 'storefront', automatic: true },
  childrens_home: { site: 'storefront', automatic: true },
  // A city works yard (world/worksGrounds.ts): its trucks come and go by the gate (ServiceSpec.roadCrew).
  yard: { site: 'grounds', automatic: true },
  // A racing circuit (world/circuit.ts): walk into the race office under the control tower.
  raceway: { tunes: 'pit', site: 'storefront', races: true },
};

/** Traits of a place's verb; places that aren't services (ATMs, lifts, properties) have none. */
export const verbOf = (verb: string): VerbTraits | undefined => VERBS[verb as ServiceVerb];
