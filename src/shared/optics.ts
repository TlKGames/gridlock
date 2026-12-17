export interface Tripod {
  id: number;
  item: string;
  x: number;
  y: number;
  alt: number;
  angle: number;
  mine?: boolean;
}
export type OpticsOp = { t: 'optic' } & (
  | { op: 'set'; u: number }
  | { op: 'pack'; id: number }
  | { op: 'look'; id: number; yaw: number; pitch: number }
);

export function inReach(a: Tripod, b: { x: number; y: number; alt: number }): boolean {
  return Math.abs(a.alt - b.alt) < 0.45 && Math.hypot(a.x - b.x, a.y - b.y) < 2.4;
}
