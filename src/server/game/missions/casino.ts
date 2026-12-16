import { dist, rectContains } from '../../../shared/math';
import { WANTED } from '../../../shared/packs';
import { Mode } from '../../../shared/protocol';
import type { Booth } from '../../../shared/world/gangSpots';
import type { Interior } from '../../../shared/world/interiors';
import type { MissionState, Player } from '../entities';
import type { World } from '../world';
import { addHeat, crime } from '../systems/wanted';
import type { KindDef } from './kinds';

interface Site { room: Interior; exit: Booth }
export interface CasinoRun extends Site {
  team: Player[];
  invited: Player[];
  call: string;
  seconds?: number;
  gathered?: number;
}

/** Only a fitted casino with a local rendezvous can offer the job. */
export function casinoSite(w: World, booths: Booth[], [min, max]: number[]): Site | undefined {
  for (const room of w.city.interiors) {
    if (room.layout !== 'casino' || room.place.verb !== 'casino' || !room.casinoVault) continue;
    if ([room.counter, room.casinoVault.at].some(p => !rectContains(room.room, p.x, p.y) ||
      w.statics.resolveCircle({ x: p.x, y: p.y }, 0.35))) continue;
    const exit = booths.find(b => {
      const d = dist(room.place.x, room.place.y, b.x, b.y);
      return d >= min && d <= max;
    });
    if (exit) return { room, exit };
  }
}

export function ready(w: World, pl: Player): boolean {
  const p = w.peds.get(pl.pid);
  return w.players.get(pl.id) === pl && !!p && !p.dead && !pl.down && !pl.jailed && pl.mode < Mode.Dead;
}

const holder = (run: CasinoRun, stage: number) => run.team[stage] ?? run.team[0];

export const casino: KindDef = {
  start(_w, _pl, st) {
    const { room, exit } = st.casino!;
    st.place = room.place.name;
    st.point = room.counter;
    st.dest = exit;
  },
  tick(w, _pl, st) {
    const run = st.casino!, { team, room } = run;
    if (!team.every(p => p.mission === st && ready(w, p))) return 'fail';
    if (st.stage === 2) {
      run.gathered = team.filter(pl => {
        const at = w.pedPos(w.peds.get(pl.pid)!);
        return dist(at.x, at.y, run.exit.x, run.exit.y) <= 8;
      }).length;
      return run.gathered === team.length ? 'pass' : 'run';
    }
    const actor = holder(run, st.stage), ped = w.peds.get(actor.pid)!;
    const at = st.point!, duration = st.stage === 0 ? 3 : 5;
    const present = (p: Player) => {
      const body = w.peds.get(p.pid)!.body;
      return p.mode === Mode.Foot && rectContains(room.room, body.x, body.y);
    };
    // Everyone must make it onto the gaming floor for the handoff.
    if (!present(actor) || dist(ped.body.x, ped.body.y, at.x, at.y) > 1 ||
        (st.stage === 1 && !team.every(present))) {
      st.heldT = undefined;
      run.seconds = undefined;
      return 'run';
    }
    st.heldT ??= w.time;
    run.seconds = Math.ceil(duration - (w.time - st.heldT));
    if (run.seconds > 0) return 'run';
    st.heldT = run.seconds = undefined;
    if (st.stage++ === 0) {
      st.point = room.casinoVault!.at;
      crime(w, ped, 'robbery', at.x, at.y);
    } else {
      st.point = run.exit;
      for (const member of team) {
        const heat = WANTED[1]?.heat ?? WANTED[0].heat;
        if (member.heat < heat) addHeat(member, heat - member.heat);
      }
      w.notify('warn', `Casino alarm at ${st.place}!`);
    }
    return 'run';
  },
  objective(st) {
    const run = st.casino!;
    if (st.stage === 2) return 'Escape together to the marked payphone';
    const name = holder(run, st.stage).name;
    return st.stage === 0 ? `${name} • Hold at the cashier cage for 3s`
      : `${name} • Hold at the vault for 5s with everyone inside`;
  },
  progress(st: MissionState) {
    const { seconds, team, gathered } = st.casino!;
    if (st.stage === 2) return `${gathered ?? 0}/${team.length} at phone`;
    return seconds ? `${seconds}s` : `${team.length} on job`;
  },
};
