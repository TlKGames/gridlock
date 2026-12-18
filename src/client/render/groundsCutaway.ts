// The parts of a grounds building's model that come off when you're in it (render/interiors.ts;
// world/grounds.ts GroundsRoom): its roof (`<model>_roof`), and its loft (`<model>_loft`) while you're
// on the ground floor. render/zooView.ts draws each in a group of its own, found by where it stands.
import type * as THREE from 'three';

const parts = new Map<string, THREE.Object3D>();
const key = (id: string, x: number, y: number) => `${id}@${Math.round(x * 10)},${Math.round(y * 10)}`;

/** Whether a model id is one of the parts that come off. */
export const cutAway = (id: string): boolean => id.endsWith('_roof') || id.endsWith('_loft');

/** A part's group, stood at (x, y). */
export function cutPart(id: string, x: number, y: number, group: THREE.Object3D): void { parts.set(key(id, x, y), group); }

/** Takes a part off (or puts it back). */
export function setCut(id: string, x: number, y: number, cut: boolean): void {
  const g = parts.get(key(id, x, y));
  if (g) g.visible = !cut;
}

export function clearCuts(){ parts.clear(); }
