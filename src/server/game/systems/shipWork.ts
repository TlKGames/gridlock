import { DEPART, RETURN, duty, freight, jobs, wages, type CrewCommand, type Shift, type ShipView } from '../../../shared/voyage';
import type { Player } from '../entities';
import type { World } from '../world';

export interface ShipLedger {
  assignments: [string, Shift][];
  paid: [string, number][];
}

/** At most one outstanding assignment per character. A ticket is never proof of work. */
export class ShipWork {
  private assignments = new Map<string, Shift>();
  private paid = new Map<string, number>();

  constructor(saved?: ShipLedger) {
    if (!Array.isArray(saved?.paid) || !Array.isArray(saved.assignments)) return;
    for (const pair of saved.paid) {
      if (!Array.isArray(pair)) continue;
      const [key, call] = pair;
      if (typeof key === 'string' && Number.isSafeInteger(call)) this.paid.set(key, call);
    }
    const reserved = new Set<string>();
    for (const entry of saved.assignments) {
      if (!Array.isArray(entry)) continue;
      const [key, s] = entry;
      if (typeof key !== 'string' || typeof s?.returned !== 'boolean' ||
          (s.returned && !freight(s.call) && s.step !== 2)) continue;
      if (!s || !Number.isSafeInteger(s.call) || !Number.isInteger(s.slot) || !jobs(s.call)[s.slot] ||
          !Number.isInteger(s.step) || s.step < 0 || s.step > (freight(s.call) ? 1 : 2) ||
          (this.paid.get(key) ?? -1) >= s.call) continue;
      const id = s.call + '/' + s.slot;
      if (reserved.has(id) || this.assignments.has(key)) continue;
      reserved.add(id);
      this.assignments.set(key, { ...s });
    }
  }

  save(): ShipLedger | undefined {
    if (!this.assignments.size && !this.paid.size) return;
    return { assignments: [...this.assignments].map(([k,s]) => [k, { ...s }]), paid: [...this.paid] };
  }

  view(key: string, call: number, seats: number): ShipView {
    const taken: number[] = [];
    for (const s of this.assignments.values()) if (s.call === call) taken.push(s.slot);
    const shift = this.assignments.get(key);
    return { aboard: false, call, seats, taken, shift: shift && { ...shift } };
  }

  cancel(key: string) {
    if (!this.assignments.get(key)?.returned) this.assignments.delete(key);
  }

  reset(key: string) { this.assignments.delete(key); this.paid.delete(key); }

  // Completed work waits at the pier even if the worker was offline at docking.
  finish(call: number, roster: Set<string>, docked: boolean) {
    for (const [key, s] of this.assignments) {
      if (s.returned) continue;
      if (!roster.has(key) || s.call !== call) this.assignments.delete(key);
      else if (docked) {
        if (freight(call) || s.step === 2) s.returned = true;
        else this.assignments.delete(key);
      }
    }
  }

  sign(key: string, call: number, slot: number) {
    if (this.assignments.has(key) || (this.paid.get(key) ?? -1) >= call ||
        !Number.isInteger(slot) || !jobs(call)[slot] || this.view(key, call, 0).taken.includes(slot)) return false;
    this.assignments.set(key, { call, slot, step: 0, returned: false });
    return true;
  }

  work(w: World, pl: Player, msg: Extract<CrewCommand, {op:'work'}>, aboard: boolean, atPier: boolean) {
    const key = pl.ownerKey, s = this.assignments.get(key);
    if (!s || s.call !== msg.call || s.step !== msg.step) return false;
    const minute = w.gameMinutes % 60;
    if (s.returned ? !atPier : !aboard || minute < DEPART || minute >= RETURN) return false;
    const cargo = freight(s.call);
    if (!s.returned && (cargo ? s.step > 0 : s.step >= 2 || (s.step === 1 && minute < 35))) return false;
    const answer = cargo || !s.returned ? duty(s).answer : 0;
    if (msg.choice !== answer) {
      w.notify('info', 'Check the order and try again.', pl);
      return false;
    }
    if (!s.returned || (cargo && !s.step)) { s.step++; return true; }
    this.assignments.delete(key);
    this.paid.set(key, s.call);
    const amount = wages(s.call, s.slot);
    w.earn(pl, amount);
    w.notify('info', 'Shift complete · $' + amount + ' paid', pl);
    return true;
  }
}
