// Saltmarsh infield. The short ends are symmetric so either approach works.
// The aprons along the sides slope down to the grass instead of forming walls.
export interface PracticeRamp { x: number; y: number }
export const GRAVITY = 9.81;
// Shorter jumps for road vehicles only. Other ballistic systems keep 1 g.
export const ROAD_GRAVITY = GRAVITY * 1.15;
export const RUN = 10, RISE = 2, DECK = 5, EDGE = 9;
export function rampHeight(r: PracticeRamp, x: number, y: number): number {
  const dx = Math.abs(x - r.x), dy = Math.abs(y - r.y);
  if (dx >= RUN || dy >= EDGE) return 0;
  return RISE * Math.min(1 - dx / RUN, (EDGE - dy) / (EDGE - DECK));
}
