// Shared screen-door pattern: openings match through every layer of an overhead structure.
import * as THREE from 'three';
import { onEyeLevel } from './eyeLevel';

/** By default only open cutaways from above. Boats share the road deck's
 * elevation, so BridgeFade also opens along the local camera sightline. */
const cutawayOn = { value: 1 };
onEyeLevel((eyes) => { cutawayOn.value = eyes ? 0 : 1; });

export class OverheadFade {
  protected enabled = cutawayOn;
  // Ground offset to the far end and reciprocal squared length. Zero for a circle.
  protected segment = new THREE.Vector3();
  protected focus = { value: new THREE.Vector4() };
  protected bounds = new THREE.Vector4(-1e9, -1e9, 1e9, 1e9);
  /** Where it opens: fully inside radius x, closed beyond y (m, across the ground); only between
   *  z and w meters above the focus. */
  protected shape = new THREE.Vector4(7.8, 13, 0.5, 1e6);
  private variants = new WeakMap<THREE.Material, THREE.Material>();

  material(source: THREE.Material): THREE.Material {
    const cached = this.variants.get(source);
    if (cached) return cached;
    const mat = source.clone();
    mat.onBeforeCompile = (shader, renderer) => {
      source.onBeforeCompile(shader, renderer);
      shader.uniforms.uCutawayBounds = { value: this.bounds };
      shader.uniforms.uCutawayFocus = this.focus;
      shader.uniforms.uCutawayShape = { value: this.shape };
      shader.uniforms.uCutawayOn = this.enabled;
      shader.uniforms.uCutawaySegment = { value: this.segment };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vCutawayPosition;')
        .replace('#include <project_vertex>', `#include <project_vertex>
          vec4 cutawayPosition = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            cutawayPosition = instanceMatrix * cutawayPosition;
          #endif
          vCutawayPosition = (modelMatrix * cutawayPosition).xyz;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vCutawayPosition;\nuniform vec4 uCutawayFocus;\nuniform vec4 uCutawayBounds;\nuniform vec4 uCutawayShape;\nuniform vec3 uCutawaySegment;\nuniform float uCutawayOn;')
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          if (uCutawayOn > 0.5 && uCutawayFocus.w > 0.0 && vCutawayPosition.y > uCutawayFocus.y + uCutawayShape.z && vCutawayPosition.y < uCutawayFocus.y + uCutawayShape.w &&
              all(greaterThanEqual(vCutawayPosition.xz, uCutawayBounds.xy)) && all(lessThanEqual(vCutawayPosition.xz, uCutawayBounds.zw))) {
            vec2 delta = vCutawayPosition.xz - uCutawayFocus.xz;
            delta -= uCutawaySegment.xy * clamp(dot(delta, uCutawaySegment.xy) * uCutawaySegment.z, 0.0, 1.0);
            float mask = uCutawayFocus.w * (1.0 - smoothstep(uCutawayShape.x, uCutawayShape.y, length(delta)));
            float pattern = mod(floor(gl_FragCoord.x) + 2.0 * floor(gl_FragCoord.y), 4.0);
            if (pattern + 0.5 < 3.0 * mask) discard;
          }`);
    };
    mat.customProgramCacheKey = () => source.customProgramCacheKey() + '-overhead-cutaway';
    this.variants.set(source, mat);
    const dispose = () => {
      this.variants.delete(source);
      source.removeEventListener('dispose', dispose);
      mat.dispose();
    };
    source.addEventListener('dispose', dispose);
    return mat;
  }
}
