// Instances that belong to a building, so the building can be hidden without extra draw calls: its
// instances (masses, rooftop gear) collapse to nothing and come back. Used by the walk-in cutaway.
import * as THREE from 'three';
import type { Door } from '../../shared/world/doors';

interface Entry { mesh: THREE.InstancedMesh; i: number; m: THREE.Matrix4 }

const byOwner = new Map<number, Entry[]>();
const hidden = new Set<number>();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

/** Remembers that instance `i` of `mesh` (now at matrix `m`) belongs to `owner`. */
export function ownInstance(owner: number, mesh: THREE.InstancedMesh, i: number, m: THREE.Matrix4): void {
  let list = byOwner.get(owner);
  if (!list) { list = []; byOwner.set(owner, list); }
  list.push({ mesh, i, m: m.clone() });
}

/** Hides or shows everything an owner has. */
export function setHidden(owner: number, hide: boolean): void {
  if (hidden.has(owner) === hide) return;
  if (hide) hidden.add(owner); else hidden.delete(owner);
  for (const e of byOwner.get(owner) ?? []) {
    e.mesh.setMatrixAt(e.i, hide ? ZERO : e.m);
    e.mesh.instanceMatrix.needsUpdate = true;
  }
}

export function streetRoom(owner:number,height:number):void{
  for(const {mesh,i} of byOwner.get(owner)??[]){
    const attr=mesh.geometry.getAttribute('aRoomH');
    if(!attr||attr.getX(i)===height)continue;
    attr.setX(i,height);
    attr.needsUpdate=true;
  }
}

/** Cut each street face overlapping the door, including split facades. Use the saved matrix
 *  even while the local player's cutaway has collapsed the instance. */
export function streetOpening(owner: number, d: Door, on: boolean): boolean {
  if (!d.street || d.f || d.roof) return false;
  let found = false;
  for (const { mesh, i, m } of byOwner.get(owner) ?? []) {
    const entry = mesh.geometry.getAttribute('aDoor') as THREE.InstancedBufferAttribute | undefined;
    if (!entry) continue;
    const front = mesh.geometry.getAttribute('aWin').getW(i);
    const side = front === 1 || front === 3;
    if (front < 0 || side !== !!d.uy) continue;
    const a = m.elements;
    const width = side ? a[10] : a[0], depth = side ? a[0] : a[10];
    const edge = (side ? a[12] : a[14]) + (front === 1 || front === 2 ? depth : -depth) / 2;
    const along = (side ? d.y - a[14] : d.x - a[12]) + width / 2;
    if (a[13] - (mesh.geometry.getAttribute('aPad')?.getX(i)??0) > 0.01 || Math.abs(edge - (side ? d.x : d.y)) > d.thick / 2 + 0.01 ||
        along + d.half <= 0 || along - d.half >= width) continue;
    entry.setXYZW(i, entry.getX(i), along, on ? d.half : 0, d.h);
    entry.needsUpdate = true;
    found = true;
  }
  return found;
}

/** Owners hidden right now. */
export const hiddenOwners = (): ReadonlySet<number> => hidden;

export function clearHidden(){ byOwner.clear(); hidden.clear(); }
