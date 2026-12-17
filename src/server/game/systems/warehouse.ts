import { Mode, type S2C } from '../../../shared/protocol';
import { address, atLine, BATCH, destination, INLET, lineFloor, locked, starter, TOOLS, VAN,
  MOTORS, type Line, type LineCommand, type Parcel } from '../../../shared/warehouse';
import type { Player } from '../entities';
import type { World } from '../world';
import { payCashFirst } from './economy';

export interface WarehouseSave {
  line: Line;
  delay: number;
  trails: number[][];
}

function count(n: number) { return Number.isSafeInteger(n) && n >= 0; }
function valid(save: WarehouseSave) {
  const l = save?.line, base = starter().cells;
  const cell = (i: number) => count(i) && i < base.length;
  if (!l || !Array.isArray(l.cells) || l.cells.length !== base.length ||
      !l.cells.every((c, i) => locked(i) ? c === base[i] : TOOLS.includes(c as typeof TOOLS[number])) ||
      !Number.isSafeInteger(l.shift) || !count(l.delivered) || !count(l.best) || l.best < l.delivered ||
      !count(l.motor) || !MOTORS[l.motor] || l.best < MOTORS[l.motor].target ||
      !count(l.revision) || typeof l.running !== 'boolean' ||
      (l.jam && (l.running || !cell(l.jam.at) || typeof l.jam.reason !== 'string')) ||
      !(Number.isFinite(save.delay) && save.delay >= 0 && save.delay <= MOTORS[l.motor].seconds + .00001) ||
      !Array.isArray(save.trails) || save.trails.length !== BATCH ||
      !save.trails.every(t => Array.isArray(t) && t.length <= base.length && t.every(cell)) ||
      !Array.isArray(l.parcels) || l.parcels.length !== BATCH) return false;
  const occupied = new Set<number>();
  return l.parcels.every((p, i) => {
    if (!p || !count(p.id) || p.id !== l.parcels[0].id + i || p.lane !== (i % 2 ? 'B' : 'A') ||
        typeof p.sorted !== 'boolean') return false;
    if (p.at === 'truck') return !p.sorted;
    if (p.at === 'van') return p.sorted;
    if (!cell(p.at) || occupied.has(p.at) || l.cells[p.at] === 'empty' ||
        (locked(p.at) && p.at !== INLET && (p.at !== VAN[p.lane] || !p.sorted))) return false;
    occupied.add(p.at);
    return true;
  }) && !(l.running && l.parcels.every(p => p.at === 'van'));
}

/** One authority per room. Revisions protect builder commands, independent of belt motion. */
export class Warehouse {
  private line = starter();
  private floor;
  private next = 0;
  private serial = 0;
  private visited = new Map<number, Set<number>>();

  constructor(private w: World, save?: WarehouseSave, private purchased?: (pl: Player) => void) {
    this.floor = lineFloor(w.city);
    this.line.shift = this.shift;
    if (save && valid(save)) {
      this.line = structuredClone(save.line);
      this.serial = this.line.parcels[BATCH - 1].id;
      this.next = w.time + save.delay;
      this.line.parcels.forEach((p, i) => this.visited.set(p.id, new Set(save.trails[i])));
      this.rollover();
    } else this.load();
  }

  private get shift() { return Math.floor((this.w.gameDay * 1440 + this.w.gameMinutes - 360) / 480); }
  get needsUpdate() { return !!this.floor && (this.running || this.line.shift !== this.shift); }

  private rollover() {
    if (this.line.shift === this.shift) return false;
    this.line.shift = this.shift;
    this.line.delivered = 0;
    return true;
  }

  save(): WarehouseSave | undefined {
    if (!this.floor || !this.line.revision) return;
    return {
      line: structuredClone(this.line),
      delay: this.running ? Math.max(0, this.next - this.w.time) : 0,
      trails: this.line.parcels.map(p => [...(this.visited.get(p.id) ?? [])]),
    };
  }

  get running() { return this.line.running; }

  private load() {
    this.line.parcels = Array.from({ length: BATCH }, (_, i) => ({
      id: ++this.serial, lane: i % 2 ? 'B' : 'A', at: 'truck', sorted: false,
    }));
    this.visited.clear();
  }

  sync(pl: Player, note?: string) {
    if (this.floor) pl.send({ t: 'warehouse', line: this.line, note } satisfies S2C);
  }

  private broadcast() {
    for (const pl of this.w.players.values()) this.sync(pl);
  }

  handle(pl: Player, m: LineCommand) {
    const w = this.w, p = w.peds.get(pl.pid), line = this.line;
    if (!p || w.players.get(pl.id) !== pl || pl.gone || pl.jailed || pl.mode !== Mode.Foot || p.vehicle ||
        p.dead || p.down || p.move || p.body.alt > .2 || !atLine(this.floor, p.body.x, p.body.y)) return;
    if (m.revision !== line.revision) return this.sync(pl, 'Line changed. Check the floor and try again.');
    switch (m.op) {
      case 'upgrade': {
        if (m.motor !== line.motor + 1) return;
        const motor = MOTORS[m.motor];
        if (!motor || line.best < motor.target) return;
        if (!payCashFirst(pl, motor.cost)) return this.sync(pl, 'Not enough money for this motor.');
        line.motor = m.motor;
        if (line.running) this.next = Math.min(this.next, w.time + motor.seconds);
        break;
      }
      case 'edit': {
        const { at, tool } = m;
        if (!Number.isInteger(at) || at < 0 || at >= line.cells.length || locked(at) || !TOOLS.includes(tool)) return;
        if (tool === line.cells[at]) return;
        if (tool === 'empty' && line.parcels.some(p => p.at === at)) return this.sync(pl, 'Reroute the parcel before removing its belt.');
        if (tool !== 'empty' && (destination(at, tool, 'A') < 0 || destination(at, tool, 'B') < 0))
          return this.sync(pl, 'That machine points off the floor.');
        line.cells[at] = tool;
        this.visited.clear();
        break;
      }
      case 'pause':
        if (!line.running) return;
        line.running = false;
        break;
      case 'start':
        if (line.running || line.parcels.every(p => p.at === 'van')) return;
        delete line.jam;
        line.running = true;
        this.next = w.time + MOTORS[line.motor].seconds;
        break;
      case 'next':
        if (line.running || !line.parcels.every(p => p.at === 'van')) return;
        this.load();
        break;
      default: return;
    }
    line.revision++;
    if (m.op === 'upgrade') this.purchased?.(pl);
    this.broadcast();
  }

  private jam(at: number, reason: string) {
    this.line.running = false;
    this.line.jam = { at, reason };
    this.line.revision++;
  }

  update() {
    const line = this.line;
    let changed = this.rollover();
    const period = MOTORS[line.motor].seconds;
    // Bound recovery after a stall. Send one snapshot even if two batches ran.
    for (let n = 0; n < 2 && line.running && this.w.time >= this.next; n++) {
      this.next += period;
      this.advance();
      changed = true;
    }
    if (this.next <= this.w.time) this.next = this.w.time + period;
    if (changed) this.broadcast();
  }

  private advance() {
    const line = this.line;
    // Reserve destinations against the start-of-step occupancy. Never mutate a
    // parcel during planning, even if a different parcel jams later in this step.
    const occupied = new Set(line.parcels.map(p => p.at));
    const moves: [Parcel, number | 'van'][] = [];
    let waiting = INLET;
    for (const p of line.parcels) {
      if (p.at === 'van') continue;
      if (p.at === 'truck') {
        if (!occupied.has(INLET)) {
          occupied.add(INLET);
          moves.push([p, INLET]);
        }
        continue;
      }
      const at = p.at, source = line.cells[at];
      if (at === VAN[p.lane]) {
        moves.push([p, 'van']);
        continue;
      }
      const to = destination(at, source, p.lane);
      if (to < 0) return this.jam(at, 'Redirect the belt');
      if (line.cells[to] === 'empty') return this.jam(at, 'Add a belt at ' + address(to));
      if (to === INLET || this.visited.get(p.id)?.has(to)) return this.jam(at, 'Redirect the loop');
      if (locked(to) && (to !== VAN[p.lane] || (!p.sorted && source !== 'sort')))
        return this.jam(at, 'Route through a sorter to van ' + p.lane);
      if (occupied.has(to)) { waiting = at; continue; }
      occupied.add(to);
      moves.push([p, to]);
    }
    if (!moves.length) return this.jam(waiting, 'Redirect the blocked belts');
    for (const [p, to] of moves) {
      if (typeof p.at === 'number') {
        if (line.cells[p.at] === 'sort') p.sorted = true;
        const seen = this.visited.get(p.id) ?? new Set<number>();
        seen.add(p.at);
        this.visited.set(p.id, seen);
      }
      if (to === 'van') {
        line.delivered++;
        line.best = Math.max(line.best, line.delivered);
        this.visited.delete(p.id);
      }
      p.at = to;
    }
    if (line.parcels.every(p => p.at === 'van')) {
      line.running = false;
      line.revision++;
    }
  }
}
