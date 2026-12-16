// Races on a circuit's courses (docs/SPEEDWAY.md slice 2): what the race HUD, the counter and the
// scoring pylon read (RaceView), and the lap tracker the server runs for every car (pure, so a check
// can drive it). A car's progress is the nearest point of the course's line, looked for a little
// behind and ahead of where it was; a lap counts when it comes over the line having been through
// every sector gate in order since the last one, so cutting across the infield doesn't count.
import type { CourseLine } from './world/circuitTrack';
import type { CarMods, RaceClass, VehicleSpec } from './packs';
import { tunedSpec } from './sim/tuning';

/** Permanent performance, independent of weather, damage and temporary boosts. */
export function rating(spec: VehicleSpec, mods?: CarMods): number {
  const car = tunedSpec(spec, mods);
  return Math.round(car.maxSpeed * 3.6 + 3 * car.accel + 10 * car.turnRate + 2 * car.grip);
}

export function eligible(score: number, group?: RaceClass): boolean {
  return group?.maxRating === undefined || score <= group.maxRating;
}

/** Lowest class the car can enter. The server checks against the chosen class instead. */
export const ratingClass = (score: number, classes?: readonly RaceClass[]) => classes?.find((c) => eligible(score, c));
export const classLabel = (c: RaceClass) => c.maxRating === undefined ? c.name : c.name + ' ≤ ' + c.maxRating;

/** Sector gates on a lap (the line itself closes the last sector). */
export const SECTORS = 3;
/** How far off its line a car can be (past the course's half width, m) and still be on the course. */
export const OFF_COURSE = 14;

/** One car in a race, in running order. `best`/`last`: lap times (ms, 0 none yet); `done`: its
 *  finishing time (ms from the green, 0 still running, -1 out of the race); `at` when its lap under
 *  way began (s from the green). `pid`: a player's id, 0 for a computer driver. */
export interface RaceCar { gate?: number; pid: number; name: string; num: number; lap: number; best: number; last: number; done: number; at: number }

/** A race as everyone sees it. `phase`: `open` taking entries (`t` seconds left), `grid` lined up
 *  for the start (`t` to the green), `racing` (`t` seconds since the green), `done` (results).
 *  `site`/`course`: the circuit (City.circuits) and its course. */
export interface RaceView {
  id: number; site: number; course: number; laps: number; host: string;
  phase: 'open' | 'grid' | 'racing' | 'done'; t: number;
  raceClass?: RaceClass;
  street?: { name: string; gates: import("./world/streetLoop").Gate[]; hostId: number };
  cars: RaceCar[];
}

/** The best laps on each course, by the course's name (driver, ms), fastest first: the race office's board. */
export type BestLaps = Record<string, [string, number][]>;
export const BOARD = 5;

/** Where a car is on a course: its point on the line, the sector gates it's been through this lap,
 *  laps done and when this one started (s). On the grid, behind the line, it's on lap -1 with its
 *  gates passed: over the line from there starts lap one (untimed), and the running order holds. */
export interface Tracker { i: number; gates: number; lap: number; lapStart: number; off: number }

export const newTracker = (i: number, now: number): Tracker => ({ i, gates: SECTORS - 1, lap: -1, lapStart: now, off: 0 });

/** The gate points on a line: SECTORS - 1 of them, evenly along it. */
const gateAt = (n: number, g: number): number => Math.floor((n * (g + 1)) / SECTORS);

/** Moves a tracker to a car at (u, w) in the circuit's frame; a finished lap's time (s), else 0. */
export function track(t: Tracker, line: CourseLine, u: number, w: number, now: number): number {
  const pts = line.pts, n = pts.length;
  // Nearest point a little behind to well ahead of where it was (a car covers ~2 points a tick).
  let best = Infinity, k = t.i;
  for (let d = -6; d <= 24; d++) {
    const j = (t.i + d + n) % n, du = pts[j][0] - u, dw = pts[j][1] - w, e = du * du + dw * dw;
    if (e < best) { best = e; k = j; }
  }
  t.off = Math.sqrt(best) - line.width / 2;
  if (t.off > OFF_COURSE) return 0; // off the course: no progress until it's back on
  const from = t.i;
  t.i = k;
  if (k === from) return 0;
  const forward = (k - from + n) % n < n / 2;
  if (!forward) {
    // Backing over the line: this lap's gates go with it (coming forward over it again won't count).
    if (k > from) t.gates = 0;
    return 0;
  }
  for (let g = 0; g < SECTORS - 1; g++) {
    const at = gateAt(n, g);
    if (passed(from, k, at, n) && t.gates === g) t.gates = g + 1;
  }
  if (k < from && t.gates === SECTORS - 1) {
    // Over the line, every gate on the way: a lap (or, off the grid, the first one under way).
    const time = now - t.lapStart;
    t.lap++; t.gates = 0; t.lapStart = now;
    return t.lap > 0 ? time : 0;
  }
  if (k < from) { t.gates = 0; t.lapStart = now; } // over the line having cut: a lap that doesn't count
  return 0;
}

/** Did moving forward from point a to b (wrapping) go over point `at`? */
function passed(a: number, b: number, at: number, n: number): boolean {
  const ahead = (at - a + n) % n, went = (b - a + n) % n;
  return ahead > 0 && ahead <= went;
}

/** How far along the race a tracker is (m): for the running order. */
export const distance = (t: Tracker, line: CourseLine): number => t.lap * line.length + (t.i * line.length) / line.pts.length;

/** A lap or race time as "1:02.35". */
export function lapClock(ms: number): string {
  const s = ms / 1000, m = Math.floor(s / 60), r = s - m * 60;
  return `${m}:${r < 10 ? '0' : ''}${r.toFixed(2)}`;
}

/** Puts a lap on a board (one row per driver, their best), fastest first and BOARD long; whether it got on. */
export function onBoard(board: [string, number][], name: string, ms: number): boolean {
  const mine = board.findIndex(([n]) => n === name);
  if (mine >= 0 && board[mine][1] <= ms) return false;
  if (mine >= 0) board.splice(mine, 1);
  board.push([name, ms]);
  board.sort((a, b) => a[1] - b[1]);
  const kept = board.length > BOARD ? board.splice(BOARD) : [];
  return !kept.some(([n, t]) => n === name && t === ms);
}
