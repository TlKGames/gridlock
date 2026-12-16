// Crime, heat and wanted levels.
import { dist2 } from '../../../shared/math';
import { flies } from '../../../shared/sim/kinds';
import { CRIMES, type CrimeKind, type CrimeSpec, lawfulFaction, RULES, WANTED, witnessFaction } from '../../../shared/packs';
import { Mode } from '../../../shared/protocol';
import type { Ped, Player } from '../entities';
import type { World } from '../world';

const MAX_HEAT = WANTED[WANTED.length - 1].heat * 1.4;

export const isLawful = (p: Ped): boolean => lawfulFaction(p.faction);

/** Is any lawful unit able to see (x,y)? Helicopters see over buildings. */
export function lawCanSee(w: World, x: number, y: number, range = RULES.heatSightRange): boolean {
  let seen = false;
  w.pedsNear(x, y, range, (p) => {
    if (seen || p.dead || !isLawful(p)) return;
    if (!w.statics.raycast(p.body.x, p.body.y, x, y, 1.4)) seen = true;
  });
  if (seen) return true;
  for (const v of w.vehicles.values()) {
    if (!flies(v.spec) || v.body.alt < 8 || v.wrecked) continue;
    const d = v.seats[0] ? w.peds.get(v.seats[0]) : undefined;
    if (d && !d.dead && isLawful(d) && dist2(v.body.x, v.body.y, x, y) < 140 * 140) return true;
  }
  // Lawful drivers see from their cars.
  w.vehiclesNear(x, y, range, (v) => {
    if (seen) return;
    const d = v.seats[0] ? w.peds.get(v.seats[0]) : undefined;
    if (d && !d.dead && isLawful(d) && !w.statics.raycast(v.body.x, v.body.y, x, y, 1.4)) seen = true;
  });
  return seen;
}

function civilianWitness(w: World, x: number, y: number, offender: Ped, range = RULES.witnessRange): boolean {
  let seen = false;
  w.pedsNear(x, y, range, (p) => {
    if (seen || p.dead || p.player || p === offender || !witnessFaction(p.faction)) return;
    if (!w.statics.raycast(p.body.x, p.body.y, x, y, 1.4)) seen = true;
  });
  return seen;
}

/** Reports a crime by a player-controlled ped: it counts in their stats and waits to be charged
 *  (onto the record if they're busted: chargePending), and adds heat only if someone saw it.
 *  `reach` scales how far off it's noticed (a suppressed shot's well under 1). */
export function crime(w: World, offender: Ped, kind: CrimeKind, x: number, y: number, reach = 1): void {
  const pl = offender.player;
  if (!pl) return;
  const spec: CrimeSpec = CRIMES[kind];
  // Counted even when it lands after you died (a rocket in flight is still yours).
  if (spec.felony && w.time >= (pl.felonyCd[kind] ?? 0)) {
    pl.crimes[kind] = (pl.crimes[kind] ?? 0) + 1;
    pl.pending[kind] = (pl.pending[kind] ?? 0) + 1;
    pl.felonyCd[kind] = w.time + (spec.cooldown ?? 0);
    w.onFelony(pl);
  }
  // Heat doesn't build while dead or in custody.
  if (pl.mode === Mode.Dead || pl.mode === Mode.Busted) return;
  const heat = spec.heat;
  if (kind === 'gunfire') {
    if (w.time - pl.gunCrimeT < 0.6) return;
    pl.gunCrimeT = w.time;
  }
  // It counts against what the district's places are worth (Sellestimate).
  w.estimates?.crime(kind, x, y);
  let add = 0;
  const k = Math.min(1.5, reach);
  const seen = lawCanSee(w, x, y, RULES.heatSightRange * k);
  if (seen) { add = heat; pl.seenT = 0; }
  else if (civilianWitness(w, x, y, offender, RULES.witnessRange * k)) add = heat * 0.5;
  if (add <= 0) return;
  if (spec.felony) pl.reports = (pl.reports ?? 0) + 1;
  addHeat(pl, add);
  // Riding together makes you accomplices: whoever did it, every player in the vehicle gets the
  // heat (the felony stays on the record of the one who did it). Anyone not in it, none.
  for (const mate of carMates(w, offender)) {
    addHeat(mate, add);
    if (seen) mate.seenT = 0;
  }
}

/** The other players riding in the same vehicle as `p` (none on foot). */
export function carMates(w: World, p: Ped): Player[] {
  const v = p.vehicle ? w.vehicles.get(p.vehicle) : undefined;
  if (!v) return [];
  const out: Player[] = [];
  for (const id of v.seats) {
    const o = id && id !== p.id ? w.peds.get(id) : undefined;
    const pl = o?.player;
    if (pl && !o!.dead && pl.mode !== Mode.Dead && pl.mode !== Mode.Busted) out.push(pl);
  }
  return out;
}

export function addHeat(pl: Player, add: number): void {
  pl.heat = Math.min(MAX_HEAT, pl.heat + add);
  refreshLevel(pl);
}

// A prison escape starts a one-minute pursuit, followed by normal heat decay.
export function pursuit(pl: Player, now: number): boolean {
  if ((pl.hearing?.status !== 'warrant' && (pl.hard?.kept?.pursuitUntil ?? 0) <= now) || pl.jailed || pl.mode >= Mode.Dead) return false;
  if (pl.heat < CRIMES.escape.heat) addHeat(pl, CRIMES.escape.heat - pl.heat);
  return true;
}

/** Busted: everything done since the last bust or death goes on the record. */
export function chargePending(pl: Player): void {
  for (const [k, n] of Object.entries(pl.pending)) pl.felonies[k] = (pl.felonies[k] ?? 0) + n;
  pl.pending = {};
}

export function clearHeat(pl: Player): void {
  pl.heat = 0;
  refreshLevel(pl);
}

function refreshLevel(pl: Player): void {
  let level = 0;
  for (let i = 0; i < WANTED.length; i++) if (pl.heat >= WANTED[i].heat) level = i + 1;
  pl.wanted = level;
  pl.lethal = level > 0 && WANTED[level - 1].lethal;
}

export function updateWanted(w: World, dt: number): void {
  for (const pl of w.players.values()) {
    const p = w.peds.get(pl.pid);
    if (!p || p.dead) continue;
    const until = pl.hard?.kept?.pursuitUntil;
    if ((until || pl.hearing?.status === 'warrant') && pursuit(pl, Date.now())) pl.seenT = 0;
    pl.seenCheckT -= dt;
    if (pl.seenCheckT <= 0) {
      pl.seenCheckT = 0.5;
      const pos = w.pedPos(p);
      const v = p.vehicle ? w.vehicles.get(p.vehicle) : undefined;
      const hot = v && w.registry.hot(p, v);
      // The most wanted player riding with you: seen together, you're wanted as much as they are
      // (a getaway driver doesn't stay clean).
      let mateHeat = 0;
      for (const mate of carMates(w, p)) if (mate.wanted > 0) mateHeat = Math.max(mateHeat, mate.heat);
      if (!hot && pl.heat <= 0 && mateHeat <= 0) continue;
      if (lawCanSee(w, pos.x, pos.y)) {
        if (hot && pl.heat < WANTED[0].heat) {
          addHeat(pl, WANTED[0].heat - pl.heat);
          w.notify('warn', 'Police recognized the reported stolen vehicle.', pl);
        }
        if (mateHeat > pl.heat) {
          const was = pl.wanted;
          addHeat(pl, mateHeat - pl.heat);
          if (was === 0) w.notify('warn', 'Police saw you riding with a wanted player.', pl);
        }
        pl.seenT = 0;
      } else pl.seenT += 0.5;
    }
    if (pl.seenT > 5) {
      pl.heat = Math.max(0, pl.heat - RULES.heatDecayPerSec * dt * (1 + pl.wanted * 0.5));
      refreshLevel(pl);
    }
  }
}
