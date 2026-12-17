// MUDLINE, the arcade's off-road racer (its look: client/arcade/racer/), a lighter cabinet version
// of the user's own game (MUDLINE): stadium trucks round a single-screen dirt track, three
// laps, up to six players at the cabinet with computer drivers making the grid up to four. Players pick vehicles and a starting circuit. Each race pays its place, plus whatever cash you pick up on the track;
// finish first or second and the pit crew bolts on your next upgrade, in a fixed order. Finish last
// and you're out: your truck races on by itself, and the game's over when every player is out.
import { type ArcadeGame, MAX_SEATS, type PadIn, STEP } from '../types';
import { aiControls } from './ai';
import { type Entry, Race } from './race';
import { SCREEN_H, SCREEN_W, trackOf } from './track';
import { TRACKS } from './tracks';
import type { Controls, Stats, Truck } from './truck';

/** MUDLINE's stadium truck. */
const STADIUM: Stats = { top: 92, accel: 78, grip: 5, turn: 3.5, mud: 0.5, land: 0.78, whoop: 0.955, jump: 1, air: 1.2, mass: 1, boost: 1.5, boostTime: 1.1 };
export const RIDES = [
  { name: 'STADIUM', stats: STADIUM },
  { name: 'BUGGY', stats: { ...STADIUM, accel: 98, top: 87, turn: 4.3, mass: 0.73, jump: 1.22, mud: 0.42 } },
  { name: 'HAULER', stats: { ...STADIUM, accel: 65, top: 99, turn: 3.1, mass: 1.4, grip: 5.8, mud: 0.7 } },
];
const CPU_NAMES = ['TEX', 'ROXY', 'DIESEL'];
/** What each place pays (last place, whatever the grid, pays nothing); the smallest grid. */
export const PRIZE = [3000, 2000, 1000, 750, 500];
export const prizeOf = (place: number, trucks: number) => (place >= trucks - 1 ? 0 : PRIZE[place] ?? 0);
const GRID = 4;
/** The pit crew's upgrades, in the order they come. */
export const UPGRADES: { name: string; add: Partial<Stats>; nitro?: number }[] = [
  { name: 'BIG TIRES', add: { grip: 0.8, turn: 0.25 } },
  { name: 'HOT ENGINE', add: { accel: 12 } },
  { name: 'LONG SHOCKS', add: { land: 0.08, whoop: 0.02, mud: 0.06 } },
  { name: 'TALL GEARS', add: { top: 7 } },
  { name: 'NITRO RACK', add: {}, nitro: 2 },
];
const SUB = 2, NITRO = 3, RESULT = 4 * 60;

export interface RacerState {
  seed: number;
  /** How many players (their trucks are the first slots, a seat each). */
  players: number;
  course: number;
  rides: number[];
  ready: boolean[];
  held: number[];
  /** Races run since choosing a starting circuit. */
  round: number;
  /** Each player's: score, upgrades fitted, out of the game, gone from the cabinet (their truck drives itself). */
  score: number[]; ups: number[]; out: boolean[]; gone: boolean[];
  race: Race;
  stage: 'select' | 'race' | 'result';
  wait: number;
  /** Each player's last race: their place, what it paid in all, the upgrade it earned. */
  place: number[]; paid: number[]; earned: string[];
  over: boolean;
}

function playerStats(ups: number, ride: number): Stats {
  const s = { ...RIDES[ride].stats };
  for (const u of UPGRADES.slice(0, ups)) for (const [k, v] of Object.entries(u.add)) s[k as keyof Stats] += v;
  return s;
}

/** A player still driving their own truck. */
const driving = (s: RacerState, side: number) => !s.out[side] && !s.gone[side];

function newRace(s: RacerState): void {
  const def = TRACKS[(s.course + s.round) % TRACKS.length];
  // The computer drivers find a little more each round.
  const hard = 1 + Math.min(8, s.round) * 0.025;
  const cpu: Stats = { ...STADIUM, top: STADIUM.top * hard, accel: STADIUM.accel * hard };
  const entries: Entry[] = [];
  for (let p = 0; p < s.players; p++) {
    const nitro = NITRO + UPGRADES.slice(0, s.ups[p]).reduce((n, u) => n + (u.nitro ?? 0), 0);
    entries.push({ slot: p, human: driving(s, p), name: `${p + 1}UP`, color: p, stats: playerStats(s.ups[p], s.rides[p]), nitro });
  }
  CPU_NAMES.slice(0, Math.max(0, GRID - s.players)).forEach((name, i) => entries.push({ slot: s.players + i, human: false, name, color: s.players + i, stats: cpu, nitro: NITRO }));
  s.race = new Race(trackOf(def), entries, def.laps, (s.seed * 31 + s.round * 7919) | 0);
  s.stage = 'race';
}

export const you = (s: RacerState, side = 0): Truck => s.race.trucks[side];

const controls = (p: PadIn): Controls => ({ steer: p.x, gas: p.a || p.y < -0.5 ? 1 : 0, brake: p.y > 0.5 ? 1 : 0, nitro: p.b });

// The first remaining seat chooses the shared course. Every player picks
// their own chassis using the same synchronized inputs as the race.
function select(s: RacerState, pads: PadIn[]): void {
  const host = s.gone.indexOf(false);
  for (let i = 0; i < s.players; i++) {
    const p = pads[i];
    if (!p || s.gone[i]) continue;
    const mask = (p.x < -0.5 ? 1 : p.x > 0.5 ? 2 : 0) | (p.y < -0.5 ? 4 : p.y > 0.5 ? 8 : 0) | (p.a ? 16 : 0) | (p.b ? 32 : 0);
    const edge = mask & ~s.held[i];
    s.held[i] = mask;
    if (edge & 32) s.ready[i] = false;
    if (s.ready[i]) continue;
    if (host === i && (edge & 3)) s.course = (s.course + (edge & 1 ? -1 : 1) + TRACKS.length) % TRACKS.length;
    if (edge & 12) s.rides[i] = (s.rides[i] + (edge & 4 ? -1 : 1) + RIDES.length) % RIDES.length;
    if (edge & 16) s.ready[i] = true;
  }
  if (--s.wait <= 0 || s.ready.every((r, i) => r || s.gone[i])) newRace(s);
}

export const RACER: ArcadeGame<RacerState> = {
  id: 'racer', name: 'MUDLINE', genre: 'Off-road racer',
  colors: { main: '#f4cc30', accent: '#de302c' },
  howTo: ['PICK TRACK AND RIDE, A READY', 'STICK STEERS, BUTTON A GAS', 'BUTTON B NITRO, DOWN BRAKES', 'FINISH LAST AND YOU\'RE OUT'],
  w: SCREEN_W, h: SCREEN_H,
  maxPerSec: 300,
  players: MAX_SEATS,
  seed: [['MOJ', 30000], ['TEX', 25000], ['RXY', 21000], ['DSL', 17500], ['BUD', 14000], ['ACE', 11000], ['JOE', 8500], ['KAY', 6000], ['LEE', 4500], ['VIN', 3000]],

  start(seed, players = 1) {
    const n = Math.max(1, Math.min(MAX_SEATS, Math.floor(players))), each = <T>(v: T) => Array.from({ length: n }, () => v);
    const s = { seed, players: n, round: 0, course: 0, rides: each(0), ready: each(false), held: each(0), score: each(0), ups: each(0), out: each(false), gone: each(false), wait: 0, place: each(-1), paid: each(0), earned: each(''), over: false } as RacerState;
    newRace(s);
    s.stage = 'select';
    s.wait = 20 * 60;
    return s;
  },

  step(s, input, others) {
    if (s.over) return;
    if (s.stage === 'select') return select(s, [input, ...(others ?? [])]);
    if (s.stage === 'result') {
      if (--s.wait > 0) return;
      if (s.out.every(Boolean)) { s.over = true; return; }
      s.round++;
      newRace(s);
      return;
    }
    const c = [input, ...(others ?? [])].map(controls);
    for (let i = 0; i < SUB; i++) s.race.step(STEP / SUB, (t) => c[t.slot] ?? c[0]);
    if (s.race.phase !== 'done') return;
    for (let p = 0; p < s.players; p++) {
      if (s.out[p]) { s.place[p] = -1; continue; }
      const me = you(s, p);
      s.place[p] = me.place;
      const last = me.place === s.race.trucks.length - 1;
      s.paid[p] = prizeOf(me.place, s.race.trucks.length) + me.cash;
      s.score[p] += s.paid[p];
      s.earned[p] = me.place <= 1 && s.ups[p] < UPGRADES.length ? UPGRADES[s.ups[p]++].name : '';
      if (last || s.gone[p]) s.out[p] = true;
    }
    s.stage = 'result';
    s.wait = RESULT;
  },

  // A player who's left the cabinet: their truck races on by itself, and they're out at the next flag.
  leave(s, seat) {
    if (seat >= s.players || s.gone[seat]) return;
    s.gone[seat] = true;
    const t = s.race.trucks.find((tr) => tr.slot === seat);
    if (t) t.human = false;
  },

  over: (s) => s.over,
  score: (s, seat = 0) => s.score[seat] ?? 0,

  demo(s) {
    if (s.stage === 'select') return { x: 0, y: 0, a: true, b: false };
    if (s.stage !== 'race') return { x: 0, y: 0, a: false, b: false };
    const c = aiControls(you(s), s.race, STEP);
    return { x: c.steer, y: c.brake > 0 ? 1 : 0, a: c.gas > 0, b: c.nitro } satisfies PadIn;
  },
};
