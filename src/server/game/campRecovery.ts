import { RULES, pedWith } from '../../shared/packs';
import { SNOW_STEP_IN } from '../../shared/sim/snow';
import { setShelters } from '../../shared/world/campProps';
import type { Camp } from '../../shared/world/camps';
import { setTask } from './ai/tasks';
import type { Census, Resident } from './census';
import type { Ped } from './entities';
import { spawnPed } from './factory';
import { vacatePost } from './systems/vacatePost';
import type { World } from './world';

/** One site at a time. Only dates and the rotation cursor persist. Rebuilding restores
 *  physical spots, never a former occupant or a copy of a household. */
export class CampRecovery {
  private lot = -1;
  private rebuilt = 0;
  private winter = false;
  private officer?: Ped;
  private checkedMorning?: number;

  constructor(private w: World, private census: Census) {
    const rules = RULES.campSweeps;
    if (rules) census.campRecovery ??= { nextDay: w.gameDay + rules.intervalDays };
    this.restore(false);
  }

  message() { return { t: 'campRecovery' as const, lot: this.lot, rebuilt: this.rebuilt, winter: this.winter }; }

  available(lot: number, unit: number): boolean {
    return lot !== this.lot || unit <= this.rebuilt;
  }

  update(members: ReadonlyMap<Resident, Camp>): void {
    const w = this.w, rules = RULES.campSweeps, state = this.census.campRecovery;
    if (!rules || !state) { this.restore(true); return; }
    const minute = w.gameMinutes - rules.hour * 60;
    if (w.gameDay >= state.nextDay && minute >= 0) {
      // Rotate through occupied sites in stable map order, skipping missed dates on a time jump.
      const occupied = new Set<number>();
      for (const [r, camp] of members) {
        if (!r.deceased && !r.moved && !this.census.households[r.household - 1].gone) occupied.add(camp.lot);
      }
      const camps = w.city.camps ?? [], start = camps.findIndex(c => c.lot === state.lastLot) + 1;
      const camp = [...camps.slice(start), ...camps.slice(0, start)].find(c => occupied.has(c.lot));
      this.census.campRecovery = camp
        ? { nextDay: w.gameDay + rules.intervalDays, lastLot: camp.lot, sweptDay: w.gameDay }
        : { nextDay: w.gameDay + 1, lastLot: state.lastLot };
      this.checkedMorning = undefined;
      if (camp) w.notify('info', 'Police cleared a camp under the L. Shelters will return over the next few days.');
    }
    this.restore(true);

    // A short local detail, streamed only near players. The event runs even off screen.
    const onDuty = this.lot >= 0 && this.census.campRecovery!.sweptDay === w.gameDay && minute >= 0 && minute < 30;
    if (!onDuty) {
      const p = this.officer;
      if (p && w.peds.get(p.id) === p) {
        delete p.duty;
        vacatePost(w, p);
        if (!p.dead && p.ai?.task === 'stand') setTask(p, 'wander');
      }
      this.officer = undefined;
    } else if (!this.officer && w.peds.size < RULES.pedCap) {
      const camp = w.city.camps!.find(c => c.lot === this.lot)!;
      const { x, y } = camp.mouth;
      if (w.nearestPlayerDist2(x, y) > RULES.spawnRadius[1] ** 2 || w.statics.resolveCircle({ x, y }, 0.4)) return;
      const angle = Math.atan2(camp.spots[0].y - y, camp.spots[0].x - x);
      const p = this.officer = spawnPed(w, pedWith('police'), x, y, angle);
      p.duty = 'campSweep';
      p.persistent = true;
      p.ai!.post = { x, y, angle, doing: 'Clearing the camp' };
      setTask(p, 'stand');
    }
  }

  private restore(announce: boolean): void {
    const w = this.w, state = this.census.campRecovery, rules = RULES.campSweeps;
    // Use continuous off-road snow, independent of road plowing and rounded snapshots.
    const snow = RULES.winterCamps, inches = w.snow.ground * SNOW_STEP_IN;
    const winter = !!snow && (this.census.winterCamps ? inches > snow.thawIn : inches >= snow.buildIn);
    const morning = w.gameDay - (rules && w.gameMinutes < rules.hour * 60 ? 1 : 0);
    if (this.checkedMorning === morning && winter === this.winter) return;
    this.census.winterCamps = winter;
    this.checkedMorning = morning;
    let lot = -1, rebuilt = 0;
    if (rules && state?.sweptDay !== undefined) {
      const elapsed = morning - state.sweptDay;
      const camp = w.city.camps?.find(c => c.lot === state.lastLot);
      if (camp && elapsed < rules.rebuildDays) {
        lot = camp.lot;
        rebuilt = Math.floor(camp.spots.length * Math.max(0, elapsed) / rules.rebuildDays);
      } else {
        this.census.campRecovery = { nextDay: state.nextDay, lastLot: state.lastLot };
      }
    }
    if (lot === this.lot && rebuilt === this.rebuilt && winter === this.winter) return;
    this.winter = winter;
    this.lot = lot;
    this.rebuilt = rebuilt;
    setShelters(w.city.camps, lot, rebuilt, winter);
    if (announce) w.broadcast(this.message());
  }
}
