import { SERVICES } from './packs';
import type { City } from './world/cityTypes';

export const COLS = 9, ROWS = 5, INLET = 18, VAN = { A: 17, B: 35 }, BATCH = 8;
export const TOOLS = ['east', 'south', 'west', 'north', 'sort', 'empty'] as const;
export type Tool = typeof TOOLS[number];
export type Cell = Tool | 'truck' | 'A' | 'B';
export const symbols: Record<Cell, string> = {
  east: '→', south: '↓', west: '←', north: '↑', sort: '⇅', empty: '·', truck: 'IN', A: 'A', B: 'B',
};
export interface Parcel {
  id: number;
  lane: keyof typeof VAN;
  at: number | 'truck' | 'van';
  sorted: boolean;
}
export const MOTORS = [
  { name: 'Standard', seconds: .75, target: 0, cost: 0 },
  { name: 'Rapid', seconds: .5, target: 8, cost: 100 },
  { name: 'Express', seconds: .3, target: 24, cost: 200 },
];
export const SHIFTS = ['6 AM – 2 PM', '2 PM – 10 PM', '10 PM – 6 AM'];

export interface Line {
  shift: number;
  delivered: number;
  best: number;
  motor: number;
  revision: number;
  cells: Cell[];
  parcels: Parcel[];
  running: boolean;
  jam?: { at: number; reason: string };
}
export type LineCommand = { t: 'warehouse'; revision: number } & (
  { op: 'upgrade'; motor: number } | { op: 'edit'; at: number; tool: Tool } | { op: 'start' | 'pause' | 'next' }
);

export function starter(): Line {
  const cells: Cell[] = Array(COLS * ROWS).fill('empty');
  cells[INLET] = 'truck';
  for (let i = 1; i < 4; i++) cells[INLET + i] = 'east';
  cells[INLET + 4] = 'sort';
  for (const lane of ['A', 'B'] as const) {
    cells[VAN[lane]] = lane;
    for (let i = 1; i <= 4; i++) cells[VAN[lane] - i] = 'east';
  }
  return { shift: 0, delivered: 0, best: 0, motor: 0, revision: 0, cells, parcels: [], running: false };
}

export function locked(i: number) { return i === INLET || i === VAN.A || i === VAN.B; }
export function address(i: number) { return String.fromCharCode(65 + i % COLS) + (1 + Math.floor(i / COLS)); }
export function destination(i: number, tool: Cell, lane: Parcel['lane']) {
  if (tool === 'sort') tool = lane === 'A' ? 'north' : 'south';
  if (tool === 'east' || tool === 'truck') return i % COLS === COLS - 1 ? -1 : i + 1;
  if (tool === 'west') return i % COLS === 0 ? -1 : i - 1;
  if (tool === 'north') return i < COLS ? -1 : i - COLS;
  if (tool === 'south') return i >= (ROWS - 1) * COLS ? -1 : i + COLS;
  return -1;
}

export function lineFloor(city: City) {
  const place = city.services.find(s => SERVICES[s.spec].id === 'swiftbox');
  const room = place && city.interiors.find(i => i.place === place);
  return room?.props.find(p => p.kind === 'belt')?.rect;
}
export function atLine(floor: ReturnType<typeof lineFloor>, x: number, y: number) {
  return !!floor && Math.hypot(Math.max(0, floor.x0-x, x-floor.x1), Math.max(0, floor.y0-y, y-floor.y1)) < 3;
}
