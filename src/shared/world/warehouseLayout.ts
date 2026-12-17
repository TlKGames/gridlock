// A warehouse's ground floor (layout 'warehouse', world/interiors.ts): pallet racks in rows running
// back from the front (the way in from the door kept clear), the office desk inside the door on the
// left with the clerk behind it, the front wall at their back. The back room's partition, when the
// room is deep enough, is interiors.ts's (ctx.back).
import { faces, type LayoutCtx, type LayoutSpots } from './layoutCtx';

export function warehouseRoom(c: LayoutCtx, swiftbox = false): LayoutSpots {
  const { ia0, ia1, T, back, doorA, prop } = c, f = faces(c);
  if (swiftbox) {
    // Recessed line with a clear aisle between the entry and the controls.
    // Fixed loading bays. The backs of the vehicles meet the intake and both exits.
    prop('dockTruck', doorA - 12.9, doorA - 5.4, 6.75, 9.25, 3.2);
    for (const d of [6.8, 9.2]) prop('dockVan', doorA + 5.4, doorA + 10.6, d - 1, d + 1, 2.2);
    prop('belt', doorA - 5.4, doorA + 5.4, 5, 11, .55);
    prop('desk', doorA - 5.4, doorA - 3.4, 1.4, 2.2, .8);
    for (let a = ia0 + 3.4; a + 1 <= ia1 - 1.6; a += 3.4) {
      if (a + 1 > doorA - 15 && a < doorA + 13) continue;
      prop('rack', a, a + 1, 3.2, back - 1.6, 2.6);
    }
    return { counter: c.at(doorA - 4.4, 3, f.out), clerk: c.at(doorA - 4.4, T + .55, f.in) };
  }
  for (let a = ia0 + 3.4; a + 1.0 <= ia1 - 1.6; a += 3.4) {
    if (a + 1 > doorA - 1.6 && a < doorA + 1.6) continue;
    prop('rack', a, a + 1.0, 3.2, Math.max(4.5, back - 1.6), 2.6);
  }
  prop('desk', ia0 + 0.6, ia0 + 2.6, 1.4, 2.2, 0.8);
  // The customer stands on the room side of the desk facing it (out), the clerk between it and the
  // front wall facing in.
  return { counter: c.at(ia0 + 1.6, 3.0, f.out), clerk: c.at(ia0 + 1.6, T + 0.55, f.in) };
}
