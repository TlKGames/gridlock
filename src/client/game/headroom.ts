import { roomsNear } from '../roomIndex';
// How much room there is over your head for a chase camera (game/viewMode.ts stops it under this):
// in a walk-in room, its ceiling; upstairs in a building with a floor over yours, that floor; out in
// the open (on the street, on a roof), none.
import type { City } from '../../shared/world/cityTypes';
import { FLOOR_H, UPPER_WALL_H, isWayStrip } from '../../shared/world/levels';
import { ROOF_MIN } from '../../shared/sim/roofWalk';

/** Altitude is relative to the level, independent of the camera's eased stair height. */
export function onRoomFloor(own: { vid: number; alt: number }): boolean {
  return !own.vid && own.alt < ROOF_MIN;
}

let last = -1;

/** Headroom over the floor you're on (m), or undefined in the open. `up` is where you are on the map
 *  with your level (`f`, world/levels.ts), `floorZ` your floor's height, `room` the walk-in room
 *  you're in on the ground floor. */
export function headroom(city: City, up: { x: number; y: number; f: number }, floorZ: number, room?: { wallH: number }): number | undefined {
  if (room) return room.wallH;
  if (up.f === 0 || isWayStrip(up.f)) return undefined;
  const inside = (i: number) => {
    const r = city.buildings[i]?.rect;
    return !!r && up.x >= r.x0 && up.x <= r.x1 && up.y >= r.y0 && up.y <= r.y1;
  };
  if (!inside(last)) last = city.buildings.findIndex((_, i) => inside(i));
  const b = city.buildings[last];
  // A story over yours: its floor is a story up. On the top floor you're under the roof slab, the
  // same; only on the roof itself is the sky over you.
  if (b && roomsNear(city.interiors, up.x, up.y).some(k => {
    const i = city.interiors[k];
    return i.building === last && !i.model && i.floors[up.f - 1];
  })) return UPPER_WALL_H;
  return b && b.h > floorZ + FLOOR_H * 0.5 ? FLOOR_H : undefined;
}
