// Head and tail lenses share one draw. Mark the rear vertices before merging,
// with a cross-lens coordinate for a white inboard strip while braking in reverse.
import * as THREE from 'three';
import { VF } from '../../shared/protocol';

export function markLens(g: THREE.BufferGeometry, role: 'head' | 'tail' | 'ends'): THREE.BufferGeometry {
  const p = g.getAttribute('position'), band = new Float32Array(p.count);
  if (role !== 'head') {
    let min = Infinity, max = 0;
    for (let i = 0; i < p.count; i++) {
      const z = Math.abs(p.getZ(i));
      min = Math.min(min, z);
      max = Math.max(max, z);
    }
    // A single centered motorcycle lamp needs a coordinate across its full width.
    g.computeBoundingBox();
    const centered = g.boundingBox!.min.z < 0 && g.boundingBox!.max.z > 0 && min > max * 0.99;
    for (let i = 0; i < p.count; i++) {
      // The L uses the same lens material at both ends.
      if (role === 'ends' && p.getX(i) > 0) continue;
      const z = p.getZ(i);
      band[i] = centered ? 1.5 + 0.5 * z / max : 1 + (Math.abs(z) - min) / Math.max(0.001, max - min);
    }
  }
  return g.setAttribute('rearBand', new THREE.BufferAttribute(band, 1));
}

const variants = new WeakMap<THREE.Material, THREE.Material[]>();

/** Same shader for idle, brake, reverse and both. Keep the underlying dent
 * uniforms live and release the variants when their vehicle is retired. */
export function rearLenses(base: THREE.Material, flags: number, side: number): THREE.Material {
  const brake = !!(flags & VF.brake), reverse = !!(flags & VF.reverse);
  const state = (brake ? 1 : 0) + (reverse ? 2 : 0);
  const key = state ? state + (side + 1) * 4 : 0;
  let group = variants.get(base);
  if (!group) {
    const owned: THREE.Material[] = [];
    group = owned;
    variants.set(base, owned);
    const dispose = () => {
      owned.forEach(m => m.dispose());
      variants.delete(base);
      base.removeEventListener('dispose', dispose);
    };
    base.addEventListener('dispose', dispose);
  }
  if (group[key]) return group[key];
  const mat = base.clone();
  const signal = new THREE.Vector3(+brake, +reverse, side);
  mat.customProgramCacheKey = () => base.customProgramCacheKey() + '|rear-lenses';
  mat.onBeforeCompile = (sh, renderer) => {
    base.onBeforeCompile(sh, renderer);
    sh.uniforms.uRearSignal = { value: signal };
    sh.vertexShader = 'attribute float rearBand; varying vec2 vRearLens;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vRearLens = vec2(rearBand, position.z);');
    sh.fragmentShader = 'uniform vec3 uRearSignal; varying vec2 vRearLens;\n' + sh.fragmentShader
      .replace('#include <opaque_fragment>', `
        if (vRearLens.x >= 0.5 && vRearLens.y * uRearSignal.z >= 0.0) {
          if (uRearSignal.y > 0.5 && (uRearSignal.x < 0.5 || vRearLens.x < 1.42))
            outgoingLight = vec3(1.0, 1.0, 0.92);
          else if (uRearSignal.x > 0.5) outgoingLight = vec3(1.0, 0.025, 0.012);
        }
        #include <opaque_fragment>`);
  };
  return group[key] = mat;
}
