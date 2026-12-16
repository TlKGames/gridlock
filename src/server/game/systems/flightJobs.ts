// Short local circuits. The airport owns the plane and its load for one slot.
// Only server movement advances the route. A desk request never awards pay.
import { PEDS, VEHICLES, vehicleIndex, ZONES } from '../../../shared/packs';
import type { FlightKind, YouState } from '../../../shared/protocol';
import { aligned, TRAINING_TIME } from '../../../shared/sim/trainer';
import type { Airport } from '../../../shared/world/airportLots';
import type { Ped, Player, Vehicle } from '../entities';
import { spawnPed, seatPed, removePed } from '../factory';
import type { World } from '../world';

type Gate = { x:number; y:number; label:string };
export interface FlightJob {
  kind: FlightKind;
  type: number;
  gates: Gate[];
  next: number;
  passenger?: Ped;
  arch?: number;
  cargo?: number;
  blocked: boolean;
  checkAt: number;
}

export function planFlight(w: World, ap: Airport, end: number, kind: FlightKind): FlightJob | undefined {
  const type = vehicleIndex(kind==='charter' ? 'charter-plane' : 'cargo-plane');
  if (type<0 || ap.ends.length!==2) return;
  const e = ap.ends[end], far = ap.ends[1-end];
  const length = Math.hypot(far.x-e.x,far.y-e.y);
  if (length<400) return;
  const along = (d:number,label:string): Gate => ({x:e.x+e.fx*d,y:e.y+e.fy*d,label});
  const gates = [along(length*.65,'Climb out')];
  const job: FlightJob = {kind,type,gates,next:0,blocked:false,checkAt:0};
  if (kind==='charter') {
    const arch = ZONES[ap.zone]?.peds?.map(p=>PEDS.findIndex(a=>a.id===p.id))
      .find(i=>i>=0 && PEDS[i].behaviour==='civilian');
    if (arch===undefined || VEHICLES[type].seats<2) return;
    job.arch = arch;
    // The seaward side is opposite the apron, whichever way the runway runs.
    const coast = along(length*.30,'Coastal flyover');
    if (ap.axis==='ns') coast.x += 85*Math.sign(e.x-ap.apron.x0);
    else coast.y += 85*Math.sign(e.y-ap.apron.y0);
    gates.push(coast);
  } else {
    const shed = w.city.lots.find(l=>l.block===ap.block && l.airport==='cargo' && l.building);
    if (!shed) return;
    const r = shed.rect;
    gates.push({x:(r.x0+r.x1)/2,y:(r.y0+r.y1)/2,label:'Cargo depot flyover'});
    job.cargo = 3;
  }
  gates.push(along(-130,'Line up for runway'));
  return job;
}

export function loadFlight(w: World, job: FlightJob, v: Vehicle) {
  if (job.arch===undefined) return;
  const p = spawnPed(w,job.arch,v.body.x,v.body.y,v.body.angle,false);
  p.persistent = true;
  seatPed(w,p,v,1);
  job.passenger = p;
}

export function clearFlight(w: World, job: FlightJob) {
  if (job.passenger && w.peds.get(job.passenger.id)===job.passenger) removePed(w,job.passenger);
  job.cargo = undefined;
}

export function flightProgress(job: FlightJob, ap: Airport, v: Vehicle, elapsed: number): YouState['flightJob'] {
  const gate = job.gates[job.next];
  const target = gate ?? {x:(ap.runway.x0+ap.runway.x1)/2,y:(ap.runway.y0+ap.runway.y1)/2};
  return {kind:job.kind,vid:v.id,x:target.x,y:target.y,step:job.next,
    label:gate?.label ?? (job.blocked ? 'Runway blocked · hold' : v.body.alt>0 ? 'Land on runway' : 'Brake to unload'),
    remaining:Math.ceil(Math.max(0,TRAINING_TIME-elapsed))};
}

export function advanceFlight(w: World, job: FlightJob, ap: Airport, v: Vehicle, pl: Player, blocked:()=>boolean) {
  const b = v.body, rider = job.passenger;
  if (pl.gone || pl.jailed || pl.down || pl.mission || pl.storyRun ||
      (job.kind==='charter' ? !rider || rider.dead || rider.hp<=0 || rider.vehicle!==v.id || v.seats[1]!==rider.id ||
        w.peds.get(rider.id)!==rider : job.cargo!==3)) return 'cancel';
  const gate = job.gates[job.next];
  if (gate) {
    if (b.alt>=30.48 && Math.hypot(b.x-gate.x,b.y-gate.y)<=52) job.next++;
    return;
  }
  const stopped = b.alt===0 && aligned(ap,b) && Math.hypot(b.vx,b.vy)<1;
  if (stopped || w.time>=job.checkAt) {
    job.checkAt = w.time+.5;
    job.blocked = blocked();
  }
  if (stopped && !job.blocked) return 'complete';
}
