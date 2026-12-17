import { dateOf } from '../../../shared/calendar';
import { BUSHEL_PRICE, COST, fieldAt, plots, type FieldCommand, type FieldView, type Plot } from '../../../shared/cultivation';
import { Mode, type S2C } from '../../../shared/protocol';
import type { Player } from '../entities';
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
}

// Integrate up to 360 growth units once at sowing. Store the deadline in elapsed
// game minutes so unloading, reconnecting and calendar display shifts cost no ticks.
const rates = { winter: .25, spring: 1, summer: 1.5, autumn: .75 };
function maturity(w: World, now: number) {
  let remaining = 360, time = now;
  for (let day = w.calendarDay; remaining > 0; day++) {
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
  private next = 0;
  private lastMinute = -1;

  constructor(private w: World, saved: FieldRecord[] = [], private changed: (pl: Player) => void) {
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
      this.records.set(r.id, { ...r });
    }
  }

  save() { return Array.from(this.records.values(), r => ({ ...r })); }

  reset(key: string) {
    for (const r of this.records.values()) if (r.owner === key) {
      this.records.set(r.id, { id: r.id, version: r.version + 1, plowed: r.plowed });
      this.broadcast();
    }
  }

  private get now() { return this.w.gameDay * 1440 + this.w.gameMinutes; }

  private view(plot: Plot, r: FieldRecord, pl: Player): FieldView {
    const minutes = r.ready === undefined ? 0 : Math.max(0, Math.ceil(r.ready - this.now));
    const stage = !r.owner ? 'idle' : r.harvested !== undefined ? 'harvested' : r.sown === undefined ? 'plowed'
      : !minutes ? 'ready' : r.treated !== undefined ? 'treated' : 'sown';
    return {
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

  update() {
    if (!this.records.size || this.w.time < this.next) return;
    this.next = this.w.time + 3;
    const previous = this.lastMinute;
    this.lastMinute = this.now;
    for (const r of this.records.values()) {
      if (r.owner && r.ready !== undefined && r.ready > previous && r.harvested === undefined &&
          Math.ceil(r.ready - previous) !== Math.ceil(r.ready - this.now)) {
        this.broadcast();
        break;
      }
    }
  }

  handle(pl: Player, msg: FieldCommand) {
    const w = this.w, p = w.peds.get(pl.pid);
    if (!p || w.players.get(pl.id) !== pl || pl.gone || pl.jailed || pl.mode !== Mode.Foot ||
        p.dead || p.down || p.vehicle || p.move || p.body.alt > .2 || w.map.isWater(p.body.x, p.body.y)) return;
    const site = fieldAt(w.city, p.body.x, p.body.y);
    if (!site || site.plot.id !== msg.id || site.buyer !== (msg.op === 'sell')) return;
    const r = this.records.get(msg.id), now = this.now;
    if (msg.version !== (r?.version ?? 0) || (r?.owner && r.owner !== pl.ownerKey)) return;
    const stage = r ? this.view(site.plot, r, pl).stage : 'idle';
    const charge = (amount: number) => {
      if (payCashFirst(pl, amount)) return true;
      w.notify('info', 'Not enough money', pl);
      return false;
    };
    if (msg.op === 'plow' && stage === 'idle') {
      for (const other of this.records.values()) if (other.owner === pl.ownerKey) return;
      if (!charge(COST.plow)) return;
      this.records.set(msg.id, { id: msg.id, version: msg.version + 1, owner: pl.ownerKey, plowed: now });
    } else {
      if (!r || !r.owner) return;
      if (msg.op === 'sow' && stage === 'plowed') {
        if (!charge(COST.sow)) return;
        r.sown = now;
        r.ready = maturity(w, now);
      } else if (msg.op === 'treat' && stage === 'sown') {
        if (!charge(COST.treat)) return;
        r.treated = now;
      } else if (msg.op === 'harvest' && stage === 'ready') {
        r.yield = this.view(site.plot, r, pl).bushels;
        r.harvested = now;
      } else if (msg.op === 'sell' && stage === 'harvested') {
        r.sold = now;
        delete r.owner;
        const amount = r.yield! * BUSHEL_PRICE;
        w.earn(pl, amount);
        w.notify('money', 'Wheat sold +$' + amount, pl);
      } else return;
      r.version++;
    }
    this.changed(pl);
    this.broadcast();
  }
}
