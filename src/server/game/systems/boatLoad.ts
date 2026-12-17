import type { Player, Vehicle } from '../entities';
import type { World } from '../world';
import { gearWeight } from '../items/gear';

// Gameplay estimates. A commercial unit includes ice and its share of a tote.
export const catchKg = (units:number) => units * 25;
export const crewKg = (pl?:Player|null) => 82 + (pl ? Math.round(gearWeight(pl.gear)) : 0);

export function weighBoat(w:World,v:Vehicle) {
  let kg = v.holdKg ?? 0;
  for (const id of v.seats) if (id) kg += crewKg(w.peds.get(id)?.player);
  v.body.payload = kg;
}
