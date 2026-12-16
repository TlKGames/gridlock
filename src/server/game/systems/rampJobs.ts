// Offers live only as long as a parked flight. Vehicle entry is the claim and
// the simulation observes delivery. Neither pay nor completion comes from a client.
import { Mode, type YouState } from '../../../shared/protocol';
import type { Player, Vehicle } from '../entities';
import { unseatPed } from '../factory';
import type { World } from '../world';
import type { Pt } from './airlinerRoutes';

export interface RampJob {
  flight: number;
  stand: number;
  kind: 'bags' | 'fuel';
  vehicle: Vehicle;
  target: Pt;
  pay: number;
  claimBy: number;
  due: number;
  driver?: Player;
  stopped?: number;
}

const serviceTime = (j: RampJob) => j.kind === 'bags' ? 3 : 6;
const eligible = (pl: Player) => !pl.jailed && !pl.gone && !pl.down && pl.mode === Mode.Foot &&
  !pl.mission && !pl.storyRun;

export function canClaim(w: World, j: RampJob, pl: Player): boolean {
  return !j.driver && eligible(pl) && w.time < j.claimBy && w.vehicles.has(j.flight) &&
    w.vehicles.get(j.vehicle.id) === j.vehicle && !j.vehicle.seats.some(Boolean);
}

// A crew vehicle stays reserved until the owner of the stand consumes the result.
export function workRamp(w: World, j: RampJob): 'working' | 'delivered' | 'resume' {
  const v = j.vehicle;
  if (w.time >= j.due || !w.vehicles.has(j.flight) || w.vehicles.get(v.id) !== v ||
      v.wrecked || v.burning >= 0 || v.towedBy || v.recoveryDriver) return 'resume';
  const ped = w.peds.get(v.seats[0]), pl = ped?.player;
  if (!pl && !j.driver && w.time < j.claimBy) return 'working';
  if (!pl || !ped || ped.vehicle !== v.id || ped.seat !== 0 || ped.dead || ped.down > 0 ||
      !eligible(pl) || w.players.get(pl.id) !== pl) return 'resume';
  if (!j.driver) {
    if (w.time >= j.claimBy) return 'resume';
    j.driver = pl;
    w.notify('info', 'Stand ' + j.stand + ' · Stop on the marker. Exit to hand the job back.', pl);
  }
  if (j.driver !== pl) return 'resume';
  const b = v.body;
  if (Math.hypot(b.x - j.target.x, b.y - j.target.y) > (j.kind === 'bags' ? 2.5 : 4) ||
      Math.hypot(b.vx, b.vy) > 0.5 || Math.abs(b.av) > 0.2 || Math.abs(b.alt) > 1) {
    j.stopped = undefined;
    return 'working';
  }
  j.stopped ??= w.time;
  return w.time - j.stopped >= serviceTime(j) ? 'delivered' : 'working';
}

export function handBack(w: World, j: RampJob, delivered: boolean): void {
  const v = j.vehicle, pl = j.driver;
  if (w.rampJobs.get(v.id) !== j) return;
  w.rampJobs.delete(v.id);
  if (!pl) return;
  const ped = w.peds.get(pl.pid);
  if (ped?.vehicle === v.id && v.seats[0] === ped.id) {
    unseatPed(w, ped);
    v.ctl.throttle = v.ctl.steer = 0;
    v.body.vx = v.body.vy = v.body.av = 0;
  }
  if (w.players.get(pl.id) !== pl) return;
  if (delivered) {
    w.earn(pl, j.pay);
    w.onRampPaid(pl);
    w.notify('money', 'Stand ' + j.stand + ' serviced · +$' + j.pay, pl);
  } else w.notify('info', 'Stand ' + j.stand + ' returned to ground crew.', pl);
}

/** Only the nearest offer is shown. A mission or story keeps its own marker. */
export function rampView(w: World, pl: Player): YouState['ramp'] {
  if (!w.rampJobs.size || !eligible(pl)) return;
  const ped = w.peds.get(pl.pid);
  if (!ped || ped.dead || ped.down > 0) return;
  let best: RampJob | undefined, distance = 85;
  for (const j of w.rampJobs.values()) {
    if (j.driver === pl) { best = j; break; }
    if (ped.vehicle || !canClaim(w, j, pl)) continue;
    const d = Math.hypot(ped.body.x - j.vehicle.body.x, ped.body.y - j.vehicle.body.y);
    if (d < distance) { distance = d; best = j; }
  }
  if (!best) return;
  const point = best.driver ? best.target : best.vehicle.body;
  return { kind: best.kind, stand: best.stand, pay: best.pay, active: !!best.driver,
    x: Math.round(point.x * 10) / 10, y: Math.round(point.y * 10) / 10,
    seconds: Math.ceil((best.driver ? best.due : best.claimBy) - w.time),
    hold: best.stopped === undefined ? 0 : Math.max(1, Math.ceil(best.stopped + serviceTime(best) - w.time)) };
}
