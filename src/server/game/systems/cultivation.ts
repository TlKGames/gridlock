import { dateOf } from '../../../shared/calendar';
import { bid, COST, cost, fieldAt, pass, plots, TOOLS, unloading, WORK_MINUTES, type Task, type FieldCommand, type FieldView, type Plot } from '../../../shared/cultivation';
import { Mode, type S2C } from '../../../shared/protocol';
import { VEHICLES, vehicleIndex } from '../../../shared/packs';
import { parkingFits } from '../ai/parking';
import { removeVehicle, seatPed, spawnVehicle } from '../factory';
import { retype } from './hitching';
import type { Player, Vehicle } from '../entities';
import type { World } from '../world';
import { payCashFirst } from './economy';

export interface FieldRecord {
  id: string;
  version: number;
  owner?: string;
  plowed: number;
  sown?: number;
  treated?: number;
  ready?: number;
  harvested?: number;
  yield?: number;
  sold?: number;
  job?: { task: Task; due?: number; metres: number };
  sale?: { buyer: string; price: number; hauled: boolean };
}

// Integrate up to 360 growth units once at sowing. Store the deadline in elapsed
// game minutes so unloading, reconnecting and calendar display shifts cost no ticks.
const rates = { winter: .25, spring: 1, summer: 1.5, autumn: .75 };
function maturity(w: World, now: number) {
  let remaining = 360, time = now;
  for (let day = Math.floor(now / 1440) + w.calendarShift; remaining > 0; day++) {
    const rate = rates[dateOf(day, 0, w.calendar).season];
    const span = 1440 - time % 1440;
    if (remaining <= span * rate) return time + remaining / rate;
    remaining -= span * rate;
    time += span;
  }
  return time;
}

export class Cultivation {
  private records = new Map<string, FieldRecord>();
  // Only occupied machines need movement sampling. Parked jobs and growing crops
  // share the slow room clock, including work due while a farmer is disconnected.
  private live = new Map<string, { pl: Player; v: Vehicle; plot: Plot; last: number }>();
  private next = 0;
  private lastMinute = -1;

  constructor(private w: World, saved: FieldRecord[] = [], private changed: (pl?: Player) => void) {
    if (!Array.isArray(saved)) return;
    for (const r of saved) {
      if (!r || !plots(w.city).some(p => p.id === r.id) || !Number.isSafeInteger(r.version) || r.version < 1) continue;
      if (!Number.isFinite(r.plowed) || (r.owner !== undefined && (typeof r.owner !== 'string' || !r.owner || r.sold !== undefined))) continue;
      if ((r.sown === undefined) !== (r.ready === undefined)) continue;
      if (r.sown !== undefined && (!Number.isFinite(r.sown) || r.sown < r.plowed || !Number.isFinite(r.ready) || !(r.ready! > r.sown))) continue;
      if (r.treated !== undefined && (!Number.isFinite(r.treated) || !(r.treated >= r.sown! && r.treated < r.ready!))) continue;
      if ((r.harvested === undefined) !== (r.yield === undefined)) continue;
      if (r.harvested !== undefined && (!Number.isFinite(r.harvested) || !(r.harvested >= r.ready!) ||
          !Number.isInteger(r.yield) || !(r.yield! > 0 && r.yield! <= 75))) continue;
      if (r.job) {
        const j = r.job;
        if (!r.owner || !Object.hasOwn(TOOLS, j.task) || !Number.isFinite(j.metres) || j.metres < 0 ||
            (j.due !== undefined && !Number.isFinite(j.due)) || r.harvested !== undefined ||
            ((j.task === 'sow' || j.task === 'plow') !== (r.sown === undefined)) ||
            (j.task === 'treat' && r.treated !== undefined)) continue;
      }
      this.records.set(r.id, structuredClone(r));
    }
  }

  save() { return Array.from(this.records.values(), r => structuredClone(r)); }

  reset(key: string) {
    for (const r of this.records.values()) if (r.owner === key) {
      this.release(key);
      this.records.set(r.id, { id: r.id, version: r.version + 1, plowed: r.plowed });
      this.broadcast();
    }
  }

  private get now() { return this.w.gameDay * 1440 + this.w.gameMinutes; }

  private view(plot: Plot, r: FieldRecord, pl: Player): FieldView {
    const minutes = r.ready === undefined ? 0 : Math.max(0, Math.ceil(r.ready - this.now));
    const stage = !r.owner ? 'idle' : r.harvested !== undefined ? 'harvested' : r.sown === undefined ? 'plowed'
      : !minutes ? 'ready' : r.treated !== undefined ? 'treated' : 'sown';
    const live = r.owner === pl.ownerKey ? this.live.get(pl.ownerKey) : undefined;
    const job = r.job;
    return {
      job: job && { task: job.task, progress: job.due === undefined ? Math.floor(100 * job.metres / pass(plot).length)
          : Math.max(0, Math.min(100, Math.floor(100 * (1 - (job.due - this.now) / WORK_MINUTES)))),
        remaining: job.due === undefined ? undefined : Math.max(0, Math.ceil(job.due - this.now)) },
      machine: live && { vid: live.v.id, detached: live.v.spec.id === 'farm_tractor', hauling: live.v.spec.id === 'field_grain' },
      id: r.id, version: r.version, mine: r.owner === pl.ownerKey, stage, minutes,
      growth: r.sown === undefined ? 0 : Math.max(0, 1 - minutes / (r.ready! - r.sown)),
      bushels: r.yield ?? Math.round(plot.bushels * (r.treated !== undefined ? 1.25 : 1)),
    };
  }

  sync(pl: Player) {
    const fields: FieldView[] = [];
    for (const plot of plots(this.w.city)) {
      const r = this.records.get(plot.id);
      if (r) fields.push(this.view(plot, r, pl));
    }
    pl.send({ t: 'fields', fields } satisfies S2C);
  }

  private broadcast() { for (const pl of this.w.players.values()) this.sync(pl); }

  private release(key: string) {
    const live = this.live.get(key);
    if (!live) return;
    this.live.delete(key);
    if (this.w.vehicles.get(live.v.id) === live.v) removeVehicle(this.w, live.v);
  }

  leave(pl: Player) {
    const live = this.live.get(pl.ownerKey);
    if (!live) return;
    this.release(pl.ownerKey);
    this.records.get(live.plot.id)!.version++;
    this.changed();
    this.broadcast();
  }

  private finish(plot: Plot, r: FieldRecord, task: Task, at: number) {
    if (task === 'plow') r.plowed = at;
    if (task === 'sow') {
      r.sown = at;
      r.ready = maturity(this.w, at);
    }
    if (task === 'treat') r.treated = at;
    if (task === 'harvest') {
      r.yield = Math.round(plot.bushels * (r.treated !== undefined ? 1.25 : 1));
      r.harvested = at;
    }
    delete r.job;
  }

  update() {
    const w = this.w;
    for (const live of this.live.values()) {
      const { pl, v, plot } = live, p = w.peds.get(pl.pid);
      if (!p || p.dead || p.down || pl.gone || pl.jailed || p.vehicle !== v.id || v.seats[0] !== p.id ||
          v.wrecked || v.burning >= 0 || w.vehicles.get(v.id) !== v) {
        this.leave(pl);
        continue;
      }
      const r = this.records.get(plot.id)!, job = r.job;
      if (!job || job.due !== undefined) continue;
      const line = pass(plot), b = v.body, rect = plot.field.rect;
      const along = (b.x - line.x) * line.dx + (b.y - line.y) * line.dy;
      const delta = along - live.last;
      live.last = along;
      // The lift must be down while crossing fresh ground. Reversing and
      // retracing a completed section never earns another metre.
      if (v.spec.id !== 'field_' + job.task || v.towedBy || b.alt > .2 || delta <= 0 || delta > 1 ||
          along <= job.metres || along - delta > job.metres + .15 ||
          Math.cos(b.angle - line.angle) < .65 || b.x < rect.x0 || b.x > rect.x1 || b.y < rect.y0 || b.y > rect.y1) continue;
      const previous = Math.floor(job.metres);
      job.metres = Math.min(along, line.length);
      if (job.metres >= line.length) {
        this.finish(plot, r, job.task, this.now);
        r.version++;
        this.changed(pl);
        w.notify('info', 'Pass complete · Stop to return equipment', pl);
        this.broadcast();
      } else if (previous !== Math.floor(job.metres)) {
        if (job.task === 'harvest' && Math.floor(job.metres) % 5 === 0) this.broadcast();
        else this.sync(pl);
      }
    }
    if (!this.records.size || w.time < this.next) return;
    this.next = w.time + 3;
    const previous = this.lastMinute;
    this.lastMinute = this.now;
    let refresh = false;
    for (const r of this.records.values()) {
      if (!r.owner) continue;
      const j = r.job;
      if (j?.due !== undefined && j.due <= this.now) {
        const plot = plots(w.city).find(p => p.id === r.id)!;
        this.finish(plot, r, j.task, j.due);
        r.version++;
        this.changed();
        refresh = true;
      } else if (j?.due !== undefined || (r.ready !== undefined && r.ready > previous && r.harvested === undefined)) {
        refresh = true;
      }
    }
    if (refresh) this.broadcast();
  }

  private launch(pl: Player, plot: Plot, task: Task | 'grain', metres: number) {
    const w = this.w, p = w.peds.get(pl.pid)!;
    const type = vehicleIndex('field_' + task), line = pass(plot);
    const at = { x: line.x + metres * line.dx, y: line.y + metres * line.dy, angle: line.angle };
    if (w.map.isWater(at.x, at.y) || !parkingFits(w, VEHICLES[type], at) ||
        [...w.peds.values()].some(o => o !== p && !o.vehicle && Math.hypot(o.body.x - at.x, o.body.y - at.y) < 4)) {
      w.notify('info', 'Clear the start of the field first', pl);
      return false;
    }
    const v = spawnVehicle(w, type, at.x, at.y, at.angle, 0, { publicService: true });
    v.persistent = true;
    seatPed(w, p, v, 0);
    this.live.set(pl.ownerKey, { pl, v, plot, last: metres });
    return true;
  }

  handle(pl: Player, msg: FieldCommand) {
    const w = this.w, p = w.peds.get(pl.pid), key = pl.ownerKey;
    if (!p || w.players.get(pl.id) !== pl || pl.gone || pl.jailed || pl.mode !== Mode.Foot ||
        p.dead || p.down || p.move || p.body.alt > .2 || w.map.isWater(p.body.x, p.body.y)) return;
    const live = this.live.get(key), site = fieldAt(w.city, p.body.x, p.body.y);
    const plot = live?.plot ?? site?.plot;
    if (!plot || plot.id !== msg.id) return;
    let r = this.records.get(msg.id);
    if (msg.version !== (r?.version ?? 0) || (r?.owner && r.owner !== key)) return;
    const now = this.now, stage = r ? this.view(plot, r, pl).stage : 'idle';
    if (live) {
      const { v } = live;
      if (!r || r.owner !== key || p.vehicle !== v.id || v.seats[0] !== p.id || v.wrecked || v.burning >= 0 || v.towedBy) return;
      if (Math.hypot(v.body.vx, v.body.vy) > .6) return w.notify('info', 'Stop first', pl);
      if (msg.op === 'return') this.release(key);
      else if (msg.op === 'toggle' && r.job && r.job.task !== 'harvest') {
        const type = vehicleIndex(v.spec.id === 'farm_tractor' ? 'field_' + r.job.task : 'farm_tractor');
        retype(w, v, type);
      } else if (msg.op === 'deliver' && stage === 'harvested' && v.spec.id === 'field_grain') {
        const buyer = unloading(w.city, v.body.x, v.body.y);
        if (!buyer || buyer.id !== msg.buyer || v.body.alt > .2 || msg.price === undefined || !this.sell(pl, r, buyer, true, msg.price)) return;
        this.release(key);
      } else return;
    } else if (p.vehicle || !site) return;
    else if (r?.job) {
      if (site.buyer || msg.op !== 'resume' || r.job.due !== undefined || !this.launch(pl, plot, r.job.task, r.job.metres)) return;
    } else if (r && stage === 'harvested') {
      if (msg.op === 'sell' && site.buyer) {
        if (!this.sell(pl, r, plot, false, msg.price)) return;
      } else if (msg.op !== 'load' || site.buyer || !this.launch(pl, plot, 'grain', 0)) return;
    } else {
      const task = stage === 'idle' ? 'plow' : stage === 'plowed' ? 'sow' : stage === 'sown' ? 'treat'
        : stage === 'ready' ? 'harvest' : undefined;
      const method = msg.op;
      if (site.buyer || !task || (method === 'drive' || method === 'hire' ? msg.task !== task : method !== task)) return;
      if (task === 'plow') for (const other of this.records.values()) if (other.owner === key) return;
      if (task === 'treat' && method === 'hire' && r!.ready! <= now + WORK_MINUTES)
        return w.notify('info', 'Too close to harvest to hire a sprayer', pl);
      const charge = method === 'drive' || method === 'hire' ? cost(task, method) : task === 'harvest' ? 0 : COST[task];
      if (pl.cash + pl.bank < charge) return w.notify('info', 'Not enough money', pl);
      if (task === 'plow') r = { id: plot.id, version: msg.version, owner: key, plowed: now };
      if (!r) return;
      if (method === 'hire' || method === 'drive') {
        r.job = { task, metres: 0, due: method === 'hire' ? now + WORK_MINUTES : undefined };
        if (method === 'drive' && !this.launch(pl, plot, task, 0)) {
          delete r.job;
          return;
        }
      } else this.finish(plot, r, task, now);
      this.records.set(plot.id, r);
      payCashFirst(pl, charge);
    }
    r.version++;
    this.changed(pl);
    this.broadcast();
  }

  private sell(pl: Player, r: FieldRecord, buyer: Plot, hauled: boolean, quote?: number) {
    const price = bid(buyer, this.w.gameDay, hauled);
    if (quote !== undefined && quote !== price) {
      this.w.notify('info', 'Bid changed · Check today’s price', pl);
      return false;
    }
    r.sale = { buyer: buyer.id, price, hauled };
    r.sold = this.now;
    delete r.owner;
    const amount = r.yield! * price;
    this.w.earn(pl, amount);
    this.w.notify('money', 'Wheat sold +$' + amount, pl);
    return true;
  }
}
