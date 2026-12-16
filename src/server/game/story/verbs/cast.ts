// Story verbs for the cast and their vehicles: put someone or something in the world, get in and
// drive (with the cast riding along), and let them go.
import { assignDriver } from '../../vehicleAccess';
import type { StoryStep } from '../../../../shared/story/types';
import { MarkKind } from '../../../../shared/marks';
import { setTask } from '../../ai/tasks';
import { seatPed, spawnPed, spawnVehicle, unseatPed } from '../../factory';
import { VEHICLES } from '../../../../shared/packs';
import type { Ped } from '../../entities';
import type { World } from '../../world';
import { actorPed, archOf, hostPed, modelOf, parkNear, type Run, runVehicle, spotOf, standNear } from '../run';
import type { Verb } from './index';

type Step<K extends StoryStep['do']> = Extract<StoryStep, { do: K }>;

/** Puts cast member `id` standing within `near` m of a point, facing it (one already out is let go
 *  first: the same part played again somewhere else). */
export function putCast(w: World, run: Run, id: string, x: number, y: number, near: number): Ped | null {
  const cast = run.mission.cast[id];
  if (!cast) return null;
  const was = actorPed(w, run, id);
  if (was && !was.dead) { was.persistent = false; if (!was.vehicle) setTask(was, 'wander'); }
  const s = standNear(w, x, y, near);
  const p = spawnPed(w, archOf(cast.arch), s.x, s.y, s.angle);
  p.persistent = true;
  p.npcName = cast.name;
  p.ai!.post = { x: s.x, y: s.y, angle: s.angle };
  setTask(p, 'stand');
  run.actors.set(id, p.id);
  run.spawned.push(p.id);
  return p;
}

/** This close (m) to where they're wanted, someone riding in a vehicle gets out and walks there. */
const STEP_OUT = 30;

export const spawn: Verb<Step<'spawn'>> = {
  start(w, run, step) {
    const at = spotOf(w, run.host, step.at, run);
    if (!at) { run.failed = `Nobody to play ${step.actor}.`; return; }
    // Riding with you, close by: out of the car and over (not a second one of them on the sidewalk).
    const was = actorPed(w, run, step.actor);
    if (was && !was.dead && was.vehicle && Math.hypot(was.body.x - at.x, was.body.y - at.y) < STEP_OUT) {
      unseatPed(w, was, true);
      const s = standNear(w, at.x, at.y, step.near ?? 6);
      was.ai!.post = { x: s.x, y: s.y, angle: s.angle };
      setTask(was, 'stand');
      return;
    }
    if (!putCast(w, run, step.actor, at.x, at.y, step.near ?? 6)) run.failed = `Nobody to play ${step.actor}.`;
  },
  tick: () => 'done',
};

export const vehicle: Verb<Step<'vehicle'>> = {
  start(w, run, step) {
    const at = spotOf(w, run.host, step.at, run);
    if (!at) { run.failed = 'Nowhere to park it.'; return; }
    // A bay (in a van lot) is where it's parked; an animal stands right there; anything else, the
    // nearest place to leave it.
    const spec = VEHICLES[modelOf(step.model)];
    const kerb = step.at.startsWith('bay:') ? at : spec.movement === 'legs' ? standNear(w, at.x, at.y, 2) : parkNear(w, spec, at.x, at.y);
    const v = spawnVehicle(w, modelOf(step.model), kerb.x, kerb.y, kerb.angle, step.color ?? -1, { publicService: true });
    v.persistent = true;
    run.vehicles.set(step.id, v.id);
    run.spawned.push(v.id);
  },
  tick: () => 'done',
};

export const board: Verb<Step<'board'>> = {
  start(w, run, step) {
    const v = runVehicle(w, run, step.vehicle);
    const me = hostPed(w, run);
    if (!v || !me) { run.failed = 'The van is gone.'; return; }
    assignDriver(w, v, me.id, 'mission'); // it's yours to drive: not stolen
    run.objective = step.objective;
    run.point = { x: v.body.x, y: v.body.y, kind: MarkKind.Vehicle };
  },
  tick(w, run, step) {
    const v = runVehicle(w, run, step.vehicle), me = hostPed(w, run);
    if (!v || v.wrecked || !me) { run.failed = 'The van was wrecked.'; return 'run'; }
    run.point = { x: v.body.x, y: v.body.y, kind: MarkKind.Vehicle };
    if (me.vehicle !== v.id) return 'run';
    // The ride-alongs get in as you do, in the seats beside and behind you.
    let seat = 1;
    for (const id of step.riders ?? []) {
      const p = actorPed(w, run, id);
      while (seat < v.seats.length && v.seats[seat]) seat++;
      if (!p || p.dead || seat >= v.seats.length) continue;
      if (p.vehicle) unseatPed(w, p, false);
      seatPed(w, p, v, seat);
    }
    return 'done';
  },
};

export const dismiss: Verb<Step<'dismiss'>> = {
  start(w, run, step) {
    for (const id of step.actors ?? [...run.actors.keys()]) {
      const p = actorPed(w, run, id);
      if (!p || p.dead) continue;
      if (p.vehicle) unseatPed(w, p, true);
      p.persistent = false;
      setTask(p, 'wander');
      run.actors.delete(id);
    }
  },
  tick: () => 'done',
};
