// Only built facilities create airport work. Use the same anchors for hiring and
// visible duty. These posts are separate from the terminal bar and vehicle AI.
import type { City, Lot } from '../../shared/world/cityTypes';
import type { Spot } from '../../shared/world/interiors';

export interface AirportPost extends Spot {
  lot: number;
  duty: string;
  profession: string;
  indoor: boolean;
}

export function airportPosts(city: City): AirportPost[] {
  const posts: AirportPost[] = [];
  const add = (lot: number, profession: string, n: number, spot: Spot, indoor = false) =>
    posts.push({ ...spot, lot, profession, duty: 'airport/' + profession + '/' + n, indoor });

  for (const ap of city.airports ?? []) {
    const terminal = city.lots[ap.terminal];
    const room = city.interiors.find(i => i.place.lot === ap.terminal)?.terminal;
    if (!room || terminal?.airport !== 'terminal' || !terminal.building || terminal.block !== ap.block) continue;
    room.screeners.forEach((spot, i) => add(ap.terminal, 'airport_screener', i, spot, true));
    for (const stand of ap.stands) {
      // Removing a stand must not renumber the workers at the remaining gates.
      const agent = room.agents[stand.n - 1];
      if (!agent || !room.gates[stand.n - 1]) continue;
      add(ap.terminal, 'gate_agent', stand.n, agent, true);
      const { x, y, angle } = stand;
      // Stand off the nose line, opposite the tug and baggage tractor.
      add(ap.terminal, 'ramp_agent', stand.n, {
        x: x + 6 * Math.sin(angle), y: y - 6 * Math.cos(angle), angle: angle + Math.PI / 2,
      });
    }

    // Towers and hangars have solid shells. Use the apron side of the building.
    const outside = (lot: Lot, profession: string) => {
      const b = lot.building!.rect;
      let x = (b.x0 + b.x1) / 2, y = (b.y0 + b.y1) / 2;
      const angle = ap.axis === 'ns' ? (x > ap.apron.x1 ? Math.PI : 0)
        : (y > ap.apron.y1 ? -Math.PI / 2 : Math.PI / 2);
      x += Math.cos(angle) * ((b.x1 - b.x0) / 2 + 1.5);
      y += Math.sin(angle) * ((b.y1 - b.y0) / 2 + 1.5);
      add(lot.id, profession, 0, { x, y, angle });
    };
    const tower = city.lots[ap.tower];
    if (tower?.block === ap.block && tower.airport === 'tower' && tower.building?.kind === 'tower')
      outside(tower, 'air_traffic_controller');
    for (const id of city.blocks[ap.block].lots) {
      const lot = city.lots[id];
      if (lot?.airport === 'hangar' && lot.building?.kind === 'hangar') outside(lot, 'aircraft_mechanic');
    }
  }
  return posts;
}
