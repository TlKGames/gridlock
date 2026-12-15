// A vehicle's wheels turning with the road. The Blender models keep all of a vehicle's wheels apart
// from its body as one `wheels` part, with every wheel's hub (art/parts.py spins, art/build.py). Each
// vertex is tagged with its own wheel's hub (center across the side: x along the vehicle, y up), and
// one shader turns every wheel round its hub by the distance rolled over its radius (the hub's
// height off the road): one draw for all of a vehicle's wheels. Each vehicle has its own material,
// its own `roll`; they share one compiled program.
import * as THREE from 'three';

/** A vertex's wheel: the hub nearest it along the side (wheels on one axle turn about one line). */
export function hubbed(geo: THREE.BufferGeometry, hubs: number[]): THREE.BufferGeometry {
  const pos = geo.attributes.position, out = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    let best = 0, bd = Infinity;
    for (let h = 0; h < hubs.length; h += 3) {
      const d = (x - hubs[h]) ** 2 + (y - hubs[h + 1]) ** 2;
      if (d < bd) { bd = d; best = h; }
    }
    out[i * 2] = hubs[best];
    out[i * 2 + 1] = hubs[best + 1];
  }
  geo.setAttribute('hub', new THREE.BufferAttribute(out, 2));
  return geo;
}

/** The turn about each hub (model space: x forward, y up, the axle along z): a wheel rolling
 *  forward turns its top toward the front. */
const TURN = `float wheelA = -uRoll / max(hub.y, 0.05);
  mat2 wheelR = mat2(cos(wheelA), sin(wheelA), -sin(wheelA), cos(wheelA));`;

/** `depth`: the same turn for the sun's shadow map (the mesh's customDepthMaterial). A pass that
 *  draws the wheels unturned puts an unturned copy over the turned one once the car has rolled:
 *  the shadow map shadowed each tire with its own copy, and the x-ray of the car you drive showed
 *  pale stripes round every wheel. */
export interface WheelSpin { material: THREE.MeshStandardMaterial; depth: THREE.MeshDepthMaterial; roll: { value: number } }

/** Rubber: the tires (the darkest colors on a wheel, in linear light) are matte and not metal, so
 *  their facets don't flash in bands as they turn; rims and hubcaps keep the body's sheen. */
const RUBBER = `#include <metalnessmap_fragment>
  float rubber = 1.0 - smoothstep(0.07, 0.11, max(vColor.r, max(vColor.g, vColor.b)));
  roughnessFactor = mix(roughnessFactor, 0.92, rubber);
  metalnessFactor = mix(metalnessFactor, 0.0, rubber);`;

/** A vehicle's wheel material (painted like its body, vertex colors) and the distance it's rolled (m). */
export function wheelSpin(): WheelSpin {
  const roll = { value: 0 };
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.38 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRoll = roll;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 hub;\nuniform float uRoll;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${TURN}\nobjectNormal.xy = wheelR * objectNormal.xy;`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.xy = hub + wheelR * (transformed.xy - hub);');
    shader.fragmentShader = shader.fragmentShader.replace('#include <metalnessmap_fragment>', RUBBER);
  };
  material.customProgramCacheKey = () => 'wheel-spin';
  const depth = turnedCopy(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), roll);
  return { material, depth, roll };
}

/** Turns a material's vertices like the wheels' (positions only: for passes with no lighting). */
function turnedCopy<M extends THREE.Material>(m: M, roll: { value: number }): M {
  const key = m.customProgramCacheKey();
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uRoll = roll;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 hub;\nuniform float uRoll;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${TURN}\ntransformed.xy = hub + wheelR * (transformed.xy - hub);`);
  };
  m.customProgramCacheKey = () => key + '|wheel-turn';
  return m;
}

/** A mesh of turning wheels: drawn, shadowed and seen through things (render/xray.ts) turned alike.
 *  `userData.turned` gives any pass that draws it with a material of its own a turned copy. */
export function spinMesh(geo: THREE.BufferGeometry, spin: WheelSpin): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  const m = new THREE.Mesh(geo, spin.material);
  m.customDepthMaterial = spin.depth;
  m.userData.turned = <M extends THREE.Material>(base: M): M => turnedCopy(base.clone() as M, spin.roll);
  return m;
}

/** Each frame: rolled on by its speed along its heading (m/s) for `dt` s (backwards turns them back). */
export function roll(spin: WheelSpin, forward: number, dt: number): void {
  spin.roll.value += forward * dt;
}
