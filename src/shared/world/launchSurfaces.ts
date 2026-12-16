import type { Rect } from '../math';
import { SERVICES, UNIVERSE } from '../packs';
import type { City } from './cityTypes';

// Swiftbox's raised loading platform runs parallel to the warehouse. The long
// approach faces the low end of the lot, leaving the fleet exit and doors clear.
export interface LoadingDock { x: number; y: number; vertical: boolean }
export const DOCK_UP = 1.2, HALF = 4, SHOULDER = 6, BACK = 14, LEVEL = 6, LIP = 3;
export function loadingDock(city: City): LoadingDock | undefined {
  if (UNIVERSE.id !== 'bayhaven' || city.authored) return;
  const l = city.lots.find(l => l.campus !== undefined && SERVICES[l.campus]?.id === 'swiftbox');
  const b = l?.building?.rect;
  if (!b || !l) return;
  const vertical = l.front === 1 || l.front === 3;
  const lo = vertical ? b.y0 : b.x0, hi = vertical ? b.y1 : b.x1;
  const sign = l.front === 0 || l.front === 3 ? -1 : 1;
  const edge = vertical ? (sign > 0 ? b.x1 : b.x0) : (sign > 0 ? b.y1 : b.y0);
  const outer = vertical ? (sign > 0 ? l.rect.x1 : l.rect.x0) : (sign > 0 ? l.rect.y1 : l.rect.y0);
  if (hi - lo < 100 || (outer-edge)*sign < 19) return;
  const along = lo + (hi-lo)*.35, across = edge + sign*10;
  return { x: vertical ? across : along, y: vertical ? along : across, vertical };
}

export function dockHeight(d: LoadingDock, x: number, y: number): number {
  const u = d.vertical ? y-d.y : x-d.x, v = Math.abs(d.vertical ? x-d.x : y-d.y);
  if (u <= -BACK || u >= LIP || v >= SHOULDER) return 0;
  return DOCK_UP * Math.min(1, (u+BACK)/(BACK-LEVEL), 1-u/LIP, (SHOULDER-v)/(SHOULDER-HALF));
}

// Both halves of the road deck meet at the crown. The water stays level.
export const CROWN = 1.65;
export function bridgeRise(b: Rect, y: number): number {
  return CROWN * Math.max(0, 1 - Math.abs(2*y-b.y0-b.y1)/(b.y1-b.y0));
}
