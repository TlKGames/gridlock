import { address, MOTORS, SHIFTS, COLS, locked, ROWS, symbols, TOOLS, type Line, type LineCommand, type Tool } from '../../shared/warehouse';
import type { MenuModal } from './menuModal';
import './warehouse.css';

const names = { east: 'Right', south: 'Down', west: 'Left', north: 'Up', sort: 'Sorter', empty: 'Remove' };
const cellLabel = (id: number, lane: string) => lane + '·' + String(id).padStart(2, '0');

export class WarehousePanel {
  private line?: Line;
  private tool: Tool = 'east';
  private root = document.createElement('div');
  private cells: HTMLButtonElement[] = [];
  private tools: HTMLButtonElement[] = [];
  private progress = document.createElement('span');
  private buy = document.createElement('button');
  private status = document.createElement('div');
  private action = document.createElement('button');
  private manifest = document.createElement('div');
  private active = false;

  constructor(private pane: MenuModal, private send: (m: LineCommand) => void) {
    this.root.className = 'wh-line';
    const row = (name: string) => {
      const r = document.createElement('div');
      r.className = name;
      r.dataset.menuRow = '';
      this.root.append(r);
      return r;
    };
    const controls = row('wh-controls');
    this.status.setAttribute('role', 'status');
    controls.append(this.status, this.action);
    this.action.onclick = () => {
      const l = this.line!;
      this.send({ t: 'warehouse', op: l.running ? 'pause' : l.parcels.every(p => p.at === 'van') ? 'next' : 'start', revision: l.revision });
    };
    row('wh-shift').append(this.progress, this.buy);
    this.buy.onclick = () => {
      if (this.buy.getAttribute('aria-disabled') === 'true') return;
      const { revision, motor } = this.line!;
      this.send({ t: 'warehouse', op: 'upgrade', revision, motor: motor + 1 });
    };
    const bar = row('wh-tools');
    for (const tool of TOOLS) {
      const b = document.createElement('button');
      b.textContent = symbols[tool] + '  ' + names[tool];
      b.onclick = () => { this.tool = tool; this.paint(); };
      bar.append(b);
      this.tools.push(b);
    }
    for (let y = 0; y < ROWS; y++) {
      const rack = row('wh-rack');
      for (let x = 0; x < COLS; x++) {
        const i = y * COLS + x, b = document.createElement('button');
        b.disabled = locked(i);
        b.onclick = () => this.send({ t: 'warehouse', op: 'edit', at: i, tool: this.tool, revision: this.line!.revision });
        rack.append(b);
        this.cells.push(b);
      }
    }
    const guide = document.createElement('div');
    guide.className = 'wh-guide';
    guide.textContent = 'Choose a tool, then a square. The sorter sends A up and B down. Repair a jam, then restart.';
    this.manifest.className = 'wh-manifest';
    this.root.append(guide, this.manifest);
  }

  receive(line: Line, note?: string) {
    this.line = line;
    if (this.active) this.paint(note);
  }

  open() {
    if (!this.line) return;
    this.active = true;
    this.paint();
    this.pane.open(() => ({ title: 'Swiftbox', subtitle: 'Fulfillment floor  /  Line 01', rows: [], controls: this.root }));
    this.pane.onClose = () => { this.active = false; };
  }

  private paint(note?: string) {
    const { running, jam, cells, parcels } = this.line!;
    const { shift, delivered, best, motor } = this.line!;
    const next = MOTORS[motor + 1], current = MOTORS[motor];
    const goal = delivered < MOTORS[1].target ? MOTORS[1].target : MOTORS[2].target;
    const hours = SHIFTS[((shift % 3) + 3) % 3];
    this.progress.textContent = hours + ' · ' + delivered + '/' + goal + ' loaded · ' + current.name + ' ' + current.seconds + 's';
    // MenuModal builds its navigation grid once. Keep the slot when a delivery unlocks it.
    const lockedMotor = !next || best < next.target;
    this.buy.setAttribute('aria-disabled', String(lockedMotor));
    this.buy.textContent = !next ? 'Fully upgraded' : lockedMotor ? next.name + ' ($' + next.cost + ') at ' + next.target + ' in one shift'
      : 'Buy ' + next.name + ' for all · $' + next.cost;
    this.buy.title = next ? 'Your funds buy a shared motor · ' + next.seconds + 's per step' : '';
    const complete = parcels.every(p => p.at === 'van');
    this.status.textContent = note ?? (jam ? 'Jam · ' + address(jam.at) + ' · ' + jam.reason :
      complete ? 'All parcels loaded' : running ? 'Line running' : 'Line stopped');
    this.status.className = note || jam ? 'wh-warning' : '';
    this.action.textContent = complete ? 'Next truck' : running ? 'Pause' : jam ? 'Restart' : 'Start line';
    this.tools.forEach((b, i) => b.setAttribute('aria-pressed', String(TOOLS[i] === this.tool)));
    this.cells.forEach((b, i) => {
      const part = cells[i], p = parcels.find(q => q.at === i);
      b.className = 'wh-' + part + (jam?.at === i ? ' wh-jam' : '');
      b.title = address(i) + ' · ' + part;
      b.setAttribute('aria-label', b.title);
      b.textContent = part === 'truck' ? 'TRUCK' : locked(i) ? 'VAN ' + part : symbols[part];
      if (p) {
        const tag = document.createElement('strong');
        tag.className = 'wh-' + p.lane;
        tag.textContent = cellLabel(p.id, p.lane);
        b.append(tag);
      }
    });
    this.manifest.replaceChildren();
    for (const key of ['Truck', 'Line', 'Van A', 'Van B']) {
      const items = parcels.filter(p => (p.at === 'truck' ? 'Truck' : p.at === 'van' ? 'Van ' + p.lane : 'Line') === key);
      const group = document.createElement('div'), label = document.createElement('b');
      label.textContent = key + ' · ' + items.length;
      group.append(label, items.map(p => cellLabel(p.id, p.lane)).join('  ') || '—');
      this.manifest.append(group);
    }
  }
}
