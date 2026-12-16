// Stable save keys. All quantities describe the pose, never simulation speed.
// Each cycle sets the stride angle, knee lift, arm swing, forward tilt and
// cadence multiplier. The remaining values describe weight transfer.
export interface Cycle {
  stride: number; lift: number; arms: number; lean: number; cadence: number;
}
export interface Gait {
  name: string; walk: Cycle; run: Cycle;
  sway: number; roll: number; twist: number; width: number; spring: number; limp: number;
}
const cycle = (stride: number, lift: number, arms: number, lean: number, cadence: number): Cycle =>
  ({ stride, lift, arms, lean, cadence });
const style = (name: string, walk: Cycle, run: Cycle, sway: number, roll: number, twist: number,
  width = 0, spring = 0, limp = 0): Gait => ({ name, walk, run, sway, roll, twist, width, spring, limp });

export const GAITS = {
  casual: style('Casual', cycle(.50, .65, .43, .03, 1), cycle(.74, 1.13, .79, .18, 1), .025, .025, .05),
  brisk: style('Brisk', cycle(.43, .81, .62, .10, 1.17), cycle(.68, 1.22, .95, .24, 1.10), .015, .012, .04),
  relaxed: style('Relaxed', cycle(.57, .48, .25, -.04, .89), cycle(.79, .89, .55, .11, .93), .046, .04, .08),
  swagger: style('Swagger', cycle(.54, .74, .66, -.06, .95), cycle(.77, 1.15, .91, .12, .96), .085, .09, .23, .075),
  'slow-roll': style('Slow roll', cycle(.65, .54, .32, .05, .81), cycle(.86, .98, .62, .17, .87), .105, .13, .12, .05),
  strut: style('Strut', cycle(.59, 1.08, .76, -.09, .92), cycle(.82, 1.36, 1.02, .08, .94), .045, .05, .18, -.045),
  waddle: style('Waddle', cycle(.32, .46, .24, .02, 1.3), cycle(.52, .86, .47, .14, 1.18), .14, .18, .045, .18),
  bounce: style('Bounce', cycle(.45, 1.03, .56, .06, 1.10), cycle(.70, 1.44, .88, .2, 1.07), .035, .04, .08, .025, .085),
  limp: style('Limp', cycle(.46, .68, .42, .12, 1.05), cycle(.66, 1.12, .71, .23, 1.03), .065, .06, .06, .025, 0, .48),
};
export type GaitKey = keyof typeof GAITS;
export const GAIT_KEYS = Object.keys(GAITS) as GaitKey[];
export function gaitKey(value: unknown): GaitKey {
  return typeof value === 'string' && Object.hasOwn(GAITS, value) ? value as GaitKey : 'casual';
}
