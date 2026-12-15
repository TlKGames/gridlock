// Start compiling programs before driving brings them into view for the first time.
import * as THREE from 'three';
import { texturesIn } from './sceneTextures';
import { animatedPedMaterial } from './pedestrianBody';
import { spinMesh, wheelSpin } from './wheelSpin';

const nextFrame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));

/** Start each shader pass separately. Poll completion before asking Three for the
 *  uniform locations that would otherwise stall its first draw. */
export async function warmShaders(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
  await nextFrame();
  renderer.compile(scene, camera);
  await nextFrame();
  renderer.compile(later(), camera, scene);
  if (renderer.shadowMap.enabled) {
    await nextFrame();
    const target = new THREE.WebGLRenderTarget(1, 1), was = renderer.getRenderTarget(), fog = scene.fog;
    try {
      renderer.setRenderTarget(target);
      scene.fog = null;
      renderer.compile(shadows(), camera, scene);
    } finally {
      scene.fog = fog;
      renderer.setRenderTarget(was);
      target.dispose();
    }
  }

  const gl = renderer.getContext();
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const deadline = performance.now() + 10000;
  let slice = performance.now();
  for (const program of [...(renderer.info.programs ?? [])]) {
    while (parallel && program.usedTimes > 0 && performance.now() < deadline &&
      !gl.getProgramParameter(program.program, parallel.COMPLETION_STATUS_KHR)) await nextFrame();
    if (gl.isContextLost()) return;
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
}

/** Programs first needed while driving: turning wheels and distant articulated pedestrians. */
function later(): THREE.Scene {
  const s = new THREE.Scene(), wheels = spinMesh(new THREE.BufferGeometry(), wheelSpin());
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
