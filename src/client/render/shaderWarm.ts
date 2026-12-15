// Start compiling programs before driving brings them into view for the first time.
import * as THREE from 'three';
import { xray } from './xray';
import type { SnowTracks } from './snowTracks';
import { texturesIn } from './sceneTextures';
import { animatedPedMaterial } from './pedestrianBody';
import { spinMesh, wheelSpin } from './wheelSpin';

const nextFrame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));

/** Start each shader pass separately. Poll completion before asking Three for the
 *  uniform locations that would otherwise stall its first draw. */
export async function warmShaders(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, tracks: SnowTracks): Promise<() => void> {
  // Keep the same representative materials for all presets. Creating new ones on
  // each change would keep increasing Three's program reference counts.
  const wheels = spinMesh(new THREE.BufferGeometry(), wheelSpin());
  const moving = later(wheels), casters = shadows();
  function prepareTargets(): void {
    const target = new THREE.WebGLRenderTarget(1, 1), was = renderer.getRenderTarget(), fog = scene.fog;
    try {
      renderer.setRenderTarget(target);
      scene.fog = null;
      tracks.prepare(renderer);
      if (renderer.shadowMap.enabled) renderer.compile(casters, camera, scene);
    } finally {
      scene.fog = fog;
      renderer.setRenderTarget(was);
      target.dispose();
    }
  }
  // A live preset switch changes the program key even for materials outside the
  // current view. Kick off compilation now, without waiting for uniform reads
  // or uploading the city's artwork a second time.
  function preparePreset(): void {
    renderer.compile(presetSamples(renderer, scene), camera, scene);
    renderer.compile(moving, camera, scene);
    xray.prepare(renderer, camera, wheels);
    prepareTargets();
  }

  await nextFrame();
  renderer.compile(scene, camera);
  await nextFrame();
  renderer.compile(moving, camera, scene);
  xray.prepare(renderer, camera, wheels);
  await nextFrame();
  prepareTargets();

  const gl = renderer.getContext();
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const deadline = performance.now() + 10000;
  let slice = performance.now();
  for (const program of [...(renderer.info.programs ?? [])]) {
    while (parallel && program.usedTimes > 0 && performance.now() < deadline &&
      !gl.getProgramParameter(program.program, parallel.COMPLETION_STATUS_KHR)) await nextFrame();
    if (gl.isContextLost()) return preparePreset;
    if (program.usedTimes > 0) program.getUniforms();
    if (performance.now() - slice >= 6) {
      await nextFrame();
      slice = performance.now();
    }
  }

  // Upload canvas artwork in small batches, without changing the live HUD canvas.
  let pixels = 0;
  for (const texture of texturesIn(scene)) {
    const image = texture.image;
    if (!(image instanceof HTMLCanvasElement) || texture.isRenderTargetTexture) continue;
    renderer.initTexture(texture);
    pixels += image.width * image.height;
    if (pixels >= 2_000_000 || performance.now() - slice >= 6) {
      await nextFrame();
      slice = performance.now();
      pixels = 0;
    }
  }
  return preparePreset;
}

/** A quality switch changes the shadow flags uniformly. Materials sharing one
 *  known program only need one representative. Keep every ambiguous or new
 *  variant (e.g. a material drawn both instanced and individually). */
function presetSamples(renderer: THREE.WebGLRenderer, scene: THREE.Scene): THREE.Group {
  const samples = new THREE.Group(), seen = new Set<object>();
  scene.traverse(o => {
    const material = (o as THREE.Mesh).material;
    if (!material) return;
    if (!Array.isArray(material)) {
      const state = renderer.properties.get(material) as { currentProgram?: object; programs?: Map<string, object> };
      if (state.currentProgram && state.programs?.size === 1) {
        if (seen.has(state.currentProgram)) return;
        seen.add(state.currentProgram);
      }
    }
    // Borrow the object without reparenting it or adding its children's lights.
    samples.children.push(o.children.length ? Object.assign(Object.create(o), { children: [] }) : o);
  });
  return samples;
}

/** Programs first needed while driving: turning wheels and distant articulated pedestrians. */
function later(wheels: THREE.Mesh): THREE.Scene {
  const s = new THREE.Scene();
  wheels.castShadow = wheels.receiveShadow = true;
  s.add(wheels, new THREE.SkinnedMesh(new THREE.BufferGeometry(), animatedPedMaterial));
  return s;
}

/** The sun's shadow of anything textured: three's own depth material with the caster's map, turned
 *  to the side the shadow pass draws (front faces cast from their backs, double-sided from both),
 *  for single meshes and instanced ones, tinted or not. */
function shadows(): THREE.Scene {
  const s = new THREE.Scene(), geo = new THREE.BufferGeometry(), map = new THREE.Texture();
  for (const side of [THREE.FrontSide, THREE.BackSide, THREE.DoubleSide]) {
    const mat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, side });
    const tinted = new THREE.InstancedMesh(geo, mat, 1);
    tinted.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
    s.add(new THREE.Mesh(geo, mat), new THREE.InstancedMesh(geo, mat, 1), tinted);
  }
  return s;
}
