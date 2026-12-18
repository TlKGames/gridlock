// Each bar keno screen as the server last said (systems/keno.ts): the last draw and when it came out
// (on this machine's clock, so the balls come out one by one from then), when the next is due, and
// your ticket there. Read by the ticket screen (hud/kenoScreen.ts) and the lit screen on the wall
// (render/kenoFace.ts), which listens for draws.
import type { KenoView } from '../../shared/protocol';

export interface KenoState extends KenoView { seenAt: number; nextAt: number }

/** How long each ball takes to come out on the screen (ms). */
export const BALL_MS = 450;
const screens = new Map<number, KenoState>();
const listeners: ((table: number, s: KenoState) => void)[] = [];

export const kenoOf = (table: number): KenoState | null => screens.get(table) ?? null;

export function setKeno(table: number, v: KenoView): void {
  const was = screens.get(table), now = performance.now();
  // A new draw starts its balls coming out now; the same draw (your ticket changed) keeps its place;
  // one already drawn when you came in is all out.
  const seenAt = !was ? now - v.drawn.length * BALL_MS : was.game === v.game ? was.seenAt : now;
  const s: KenoState = { ...v, seenAt, nextAt: now + v.next * 1000 };
  screens.set(table, s);
  for (const fn of listeners) fn(table, s);
}

export function onKeno(fn: (table: number, s: KenoState) => void): void { listeners.push(fn); }

/** How many of the draw's balls are out on the screen so far. */
export const ballsOut = (s: KenoState) => Math.min(s.drawn.length, Math.floor((performance.now() - s.seenAt) / BALL_MS) + 1);

export function clearKeno(){ screens.clear(); }
