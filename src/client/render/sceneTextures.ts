import * as THREE from 'three';

/** Every texture the visible scene's materials use. */
export function texturesIn(scene: THREE.Scene): Set<THREE.Texture> {
  const out = new Set<THREE.Texture>();
  scene.traverseVisible((o) => {
    const m = (o as THREE.Mesh).material;
    if (!m) return;
    for (const mat of Array.isArray(m) ? m : [m]) {
      for (const v of Object.values(mat)) if (v instanceof THREE.Texture) out.add(v);
      const u = (mat as THREE.ShaderMaterial).uniforms;
      if (u) for (const k in u) if (u[k]?.value instanceof THREE.Texture) out.add(u[k].value);
    }
  });
  return out;
}
