import * as THREE from 'three';

export interface PaintRange { start: number; count: number }

/** Stock geometry lives in the model cache. Share its immutable attributes across colors.
 * The traffic mesh appends wheels after the body, so the same vertex ranges work for both. */
export function repaint(source: THREE.BufferGeometry, ranges: PaintRange[], shade: THREE.Color): THREE.BufferGeometry {
  const result = new THREE.BufferGeometry();
  result.setIndex(source.index);
  for (const [name, attribute] of Object.entries(source.attributes)) result.setAttribute(name, attribute);
  const color = source.attributes.color.clone();
  for (const { start, count } of ranges) {
    for (let i = start; i < start + count; i++) color.setXYZ(i, shade.r, shade.g, shade.b);
  }
  result.setAttribute('color', color);
  return result;
}
